//! The small box that shows the step of a test plan you're on, over the app you're testing. It's the note box's window, so
//! saying what's wrong needs no other one, and the picture for it is taken before the box is there.

use tauri::{AppHandle, Emitter, State};

use crate::error::Result;
use crate::note;
use crate::note_box::{self, OPENED, Wanted};
use crate::pending::{OnStep, Pending, View};
use crate::plans::ListedPlan;
use crate::settings::Settings;
use crate::state::Dogear;
use crate::store::Store;
use crate::turns::lock;
use crate::{running, target, windows};

/// The step to show, or the one an ordinary note is probably about. `project` is the one of the app in front.
pub fn step_for(store: &Store, project: Option<&str>, wanted: Wanted) -> Option<OnStep> {
    let on = if wanted == Wanted::Plan {
        store.live_plan(project).map(|plan| (plan.on.clone(), plan))
    } else {
        store.testing(project?).map(|(plan, step)| (step.key, plan))
    };
    on.map(|(key, plan)| OnStep {
        place: plan.place(&key),
        project: plan.project,
        plan: plan.name,
        key,
        ..OnStep::default()
    })
}

/// From the step to a note. You may have gone to another step since the box opened.
pub fn write(store: &Store, pending: &mut Pending, wrong: bool) {
    let Some(step) = &pending.step else { return };
    let now = store.plan(&step.project, &step.plan).map(|plan| (plan.place(&plan.on), plan.on));
    let (place, key) = now.unwrap_or_else(|_| (step.place.clone(), step.key.clone()));
    pending.write(key, place, wrong);
}

/// What the box shows. The plan is read again every time: your agent may have changed it.
pub fn view(store: &Store, pending: &Pending, settings: &Settings) -> View {
    let mut view = pending.view(settings);
    if pending.goes_to().is_none() {
        let all = settings.projects(store.root());
        view.projects = all.iter().map(|project| settings.name_of(project).to_string()).collect();
    }
    if let Some(step) = pending.step.as_ref().filter(|_| pending.reading) {
        view.plan = store.plan(&step.project, &step.plan).ok();
        if pending.project.as_deref() == Some(&step.project) {
            view.version = note::version_of(&pending.told.place);
        }
        if view.plan.as_ref().is_some_and(ListedPlan::is_live) {
            view.plan_shortcut = settings.plan_shortcut.clone();
        }
        let checks = view.plan.as_ref().and_then(|plan| plan.step(&plan.on)).map(|step| step.note.clone());
        view.checks = checks.filter(|id| !id.is_empty()).and_then(|id| store.one(&step.project, &id).ok());
        view.running = running::now(settings);
    }
    view
}

/// Something's wrong at the step: the box is for your words now, with the picture that's there already.
#[tauri::command(async)]
pub fn write_on_step(app: AppHandle, dogear: State<'_, Dogear>) -> Result<()> {
    if let Some(pending) = lock(&dogear.pending).as_mut() {
        note_box::write_on(&app, &dogear, pending, true);
    }
    app.emit_to(windows::NOTE, OPENED, ())?;
    Ok(())
}

/// Back to the step, without a note.
#[tauri::command(async)]
pub fn back_to_step(app: AppHandle, dogear: State<'_, Dogear>) -> Result<()> {
    let mut writing = lock(&dogear.pending);
    let Some(pending) = writing.as_mut() else { return Ok(()) };
    let was_large = pending.drawing;
    (pending.reading, pending.drawing) = (true, false);
    let (hwnd, needs) = (pending.target.hwnd, pending.needs());
    drop(writing);
    app.emit_to(windows::NOTE, OPENED, ())?;
    if was_large { windows::show_note(&app, target::place(hwnd), needs) } else { Ok(()) }
}

/// You copied a command, so the app has the keyboard now, to paste it there. The step goes on showing.
#[tauri::command(async)]
pub fn back_to_app(app: AppHandle, dogear: State<'_, Dogear>) {
    let hwnd = lock(&dogear.pending).as_ref().filter(|pending| pending.reading).map(|pending| pending.target.hwnd);
    if let Some(hwnd) = hwnd {
        target::bring_up(hwnd);
        note_box::went_on(&app);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::plan_answers::Verdict;
    use crate::save::Kept;
    use crate::target::Target;
    use crate::told::Told;
    use chrono::Local;

    /// The step that's showing over an app of this project, which says that it's version 0.4.11.
    fn over(store: &Store, project: Option<&str>) -> Pending {
        let place = [("version".to_string(), "0.4.11".into())].into_iter().collect();
        Pending {
            number: 1,
            target: Target::none(),
            pressed: Local::now(),
            project: project.map(str::to_string),
            video: false,
            kept: Kept::default(),
            whole: None,
            told: Told { place, ..Told::default() },
            no_clip: String::new(),
            problem: String::new(),
            drawing: false,
            height: 0.0,
            step: step_for(store, project, Wanted::Plan),
            reading: true,
            went_on: false,
        }
    }

    #[test]
    fn only_the_plans_own_app_has_a_version_to_compare() {
        let folder = tempfile::tempdir().unwrap();
        let store = Store::new(folder.path().to_path_buf());
        store.add_plan("Town", "- One\n- Two", Local::now()).unwrap();
        for (project, version) in [(Some("Town"), "0.4.11"), (Some("Paint"), ""), (None, "")] {
            assert_eq!(view(&store, &over(&store, project), &Settings::default()).version, version, "{project:?}");
        }
    }

    #[test]
    fn the_shortcut_is_named_for_as_long_as_it_shows_this_plan() {
        let folder = tempfile::tempdir().unwrap();
        let store = Store::new(folder.path().to_path_buf());
        let plan = store.add_plan("Town", "- One\n- Two", Local::now()).unwrap();
        let pending = over(&store, Some("Town"));
        let shown = |settings: &Settings| view(&store, &pending, settings).plan_shortcut;
        assert_eq!(shown(&Settings::default()), "Alt+A");
        assert_eq!(shown(&Settings { plan_shortcut: String::new(), ..Settings::default() }), "");
        store.end_plan("Town", &plan.name, true).unwrap();
        assert_eq!(shown(&Settings::default()), "");
    }

    #[test]
    fn a_step_is_shown_for_any_app_and_a_note_is_only_about_its_own() {
        let folder = tempfile::tempdir().unwrap();
        let store = Store::new(folder.path().to_path_buf());
        assert_eq!(step_for(&store, Some("Town"), Wanted::Plan), None);
        let plan = store.add_plan("Town", "- One\n- Two", Local::now()).unwrap();
        store.answer_step("Town", &plan.name, "one", Some((Verdict::Done, "")), true).unwrap();
        for project in [Some("Town"), Some("Paint"), None] {
            let step = step_for(&store, project, Wanted::Plan).unwrap();
            assert_eq!((step.project.as_str(), step.key.as_str(), step.place.as_str()), ("Town", "two", "Step 2 of 2"));
        }
        assert_eq!(step_for(&store, Some("Town"), Wanted::Either).unwrap().key, "two");
        assert_eq!(step_for(&store, Some("Paint"), Wanted::Either), None);
        assert_eq!(step_for(&store, None, Wanted::Video), None);
    }
}
