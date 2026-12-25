//! The small box that shows the step of a test plan you're on, over the app you're testing. It's the note box's window, so
//! saying what's wrong needs no other one, and the picture for it is taken before the box is there.

use tauri::{AppHandle, Emitter, State};

use crate::error::Result;
use crate::note;
use crate::note_box::{OPENED, Wanted};
use crate::pending::{OnStep, Pending, View};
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
        let wanted = view.plan.as_ref().map(|plan| plan.plan.version.as_str()).unwrap_or_default();
        view.other_version = other_version(note::version_of(&pending.told.place), wanted);
        let checks = view.plan.as_ref().and_then(|plan| plan.step(&plan.on)).map(|step| step.note.clone());
        view.checks = checks.filter(|id| !id.is_empty()).and_then(|id| store.one(&step.project, &id).ok());
        if view.checks.is_some() {
            view.running = running::now(settings);
        }
    }
    view
}

/// The version the app says it is, if it's not the one to test. Empty if either doesn't say.
fn other_version(said: String, wanted: &str) -> String {
    let plain = |version: &str| version.trim_start_matches(['v', 'V']).to_lowercase();
    if wanted.is_empty() || plain(&said) == plain(wanted) { String::new() } else { said }
}

/// Something's wrong at the step: the box is for your words now, with the picture that's there already.
#[tauri::command(async)]
pub fn write_on_step(app: AppHandle, dogear: State<'_, Dogear>) -> Result<()> {
    if let Some(pending) = lock(&dogear.pending).as_mut() {
        write(&dogear.store, pending, true);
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
    let hwnd = pending.target.hwnd;
    drop(writing);
    app.emit_to(windows::NOTE, OPENED, ())?;
    if was_large { windows::show_note(&app, target::place(hwnd), None) } else { Ok(()) }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::plan_answers::Verdict;
    use chrono::Local;

    #[test]
    fn another_version_is_only_said_when_both_are_known() {
        assert_eq!(other_version("0.4.11".into(), "0.4.12"), "0.4.11");
        for (said, wanted) in [("0.4.12", "0.4.12"), ("v0.4.12", "0.4.12"), ("0.4.11", ""), ("", "0.4.12")] {
            assert_eq!(other_version(said.into(), wanted), "", "{said} {wanted}");
        }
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
