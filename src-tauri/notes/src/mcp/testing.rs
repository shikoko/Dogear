//! The test plans, for an AI: it sends one, and reads how it went.

use std::fmt::Write;
use std::fs;

use chrono::{DateTime, Local};

use super::pages::{AT_ONCE, project_name, start};
use crate::done::{Done, Seen};
use crate::error::{Error, Result};
use crate::note::{Note, Status};
use crate::plan::{self, Plan, Step};
use crate::plan_change::{Action, Change, ids};
use crate::plan_ways::has_an_if;
use crate::plans::ListedPlan;
use crate::settings;
use crate::store::{Listed, Store};

pub fn send(store: &Store, project: &str, text: &str, now: DateTime<Local>) -> Result<String> {
    let mistakes = store.check_plan(project, text);
    if !mistakes.is_empty() {
        let mut words = "The plan isn't saved. Put these right, and send all of it again:".to_string();
        for mistake in mistakes {
            let _ = write!(words, "\n- Line {}: {}", mistake.line, mistake.words);
        }
        return Err(Error::said(words));
    }
    let old = store.replaced_by(project, &plan::read(text));
    let plan = store.add_plan(project, text, now)?;
    let count = plan.steps().count();
    let left = plan.steps().filter(|step| !plan.answers.contains_key(&step.key)).count();
    let kept = if left < count { " The others keep their answers." } else { "" };
    let more = match plan.plan.steps().count() - count {
        0 => String::new(),
        1 => " 1 more depends on what they answer.".into(),
        more => format!(" {more} more depend on what they answer."),
    };
    let mut words = format!(
        "It's in Dogear as `{}`. Steps left to do: {left} of {count}.{more}{kept} Tell the person that it's there. \
         `read_results` says how it went.",
        plan.name
    );
    if plan.plan.branch.is_empty() {
        words += " It has no `Branch:`, so Dogear can only tell by its title that a later one is about the same work.";
    }
    words += still_over(&plan);
    let notes: Vec<_> = store.list().into_iter().filter(|it| it.project == project).collect();
    words += &old.map(|old| lost(&old, &plan)).unwrap_or_default();
    words += &about_notes(&plan, &notes);
    // One that has an answer is fine as it is.
    let unwritten = |step: &&Step| !step.title.is_empty() && !plan.answers.contains_key(&step.key);
    if let Some(step) = plan.plan.steps().find(unwritten) {
        let _ = write!(
            words,
            "\n\nDogear had to take \"{}\" apart by itself. Steps like that are easier to follow with `Do:`, `Menu:`, `Wait:` \
             and `See:` on lines of their own under a short step, and each command at the end of the `Do:` it's for.",
            step.text
        );
    }
    let two_ways = |step: &&Step| has_an_if(step) && !plan.answers.contains_key(&step.key);
    if let Some(step) = plan.plan.steps().find(two_ways) {
        let _ = write!(
            words,
            "\n\n\"{}\" has an if in it. End that step with `Ask:` and a yes or no question instead, and start the steps that \
             depend on it with `If yes:` or `If no:`. Dogear then only gives them the ones that are needed.",
            step.text
        );
    }
    Ok(words)
}

/// The person ended the plan, and this changed nothing about that.
fn still_over(plan: &ListedPlan) -> &'static str {
    if plan.ended {
        "\n\nThe person ended this plan, and it stays that way: nothing in it is new to test. A new step, or \
         `[again: why]` on one, brings it back."
    } else {
        ""
    }
}

/// The steps the person had answered that aren't in the plan any more, with how to keep an answer if only the words are
/// different.
fn lost(old: &ListedPlan, new: &ListedPlan) -> String {
    let answered = |step: &&Step| old.answers.contains_key(&step.key) || old.before.contains_key(&step.key);
    let gone = |step: &&Step| !new.plan.steps().any(|it| it.is_same(step));
    let mut ids: Vec<_> = old.plan.steps().filter(answered).filter(gone).map(Step::id_to_keep).collect();
    ids.dedup();
    if ids.is_empty() {
        return String::new();
    }
    let mut words = String::from(
        "\n\nThe person had answered these steps, and the plan doesn't have them any more. If you only wrote one in another \
         way, put what's here at its end and send the plan again, and it has its answer again:",
    );
    for id in ids.iter().take(AT_ONCE) {
        let _ = write!(words, "\n- [id: {id}]");
    }
    if ids.len() > AT_ONCE {
        let _ = write!(words, "\n- And {} more.", ids.len() - AT_ONCE);
    }
    words
}

/// What the plan leaves out about the person's notes: the ones to check that no step has, and the ones that a step has too
/// early.
fn about_notes(plan: &ListedPlan, notes: &[Listed]) -> String {
    let linked: Vec<_> = plan.plan.steps().map(|step| step.note.as_str()).filter(|id| !id.is_empty()).collect();
    let of_this = |note: &Note| note.fix_branch.is_empty() || note.fix_branch == plan.plan.branch;
    let loose: Vec<_> = notes
        .iter()
        .filter(|it| it.note.status == Status::Check && of_this(&it.note) && !linked.contains(&it.id.as_str()))
        .collect();
    let mut words = String::new();
    if !loose.is_empty() {
        words += "\n\nThese notes wait for the person to check them, and no step has them. If this build fixes one, put \
                  `[note: …]` with its name at the end of the step where they'd see it, with `change_plan`:";
        for it in loose.iter().take(AT_ONCE) {
            let _ = write!(words, "\n- `{}`: {}", it.id, start(&it.note.text));
        }
        if loose.len() > AT_ONCE {
            let _ = write!(words, "\n- And {} more: `list_notes` with `to_check` has them all.", loose.len() - AT_ONCE);
        }
    }
    words + &too_early(&linked, notes)
}

/// The notes that a step has before the person can see what was changed for them.
fn too_early(linked: &[&str], notes: &[Listed]) -> String {
    let early = notes.iter().filter(|it| linked.contains(&it.id.as_str()) && it.note.fix.is_empty());
    let early: Vec<_> = early.map(|it| format!("`{}`", it.id)).collect();
    if early.is_empty() {
        return String::new();
    }
    format!(
        "\n\nThe person can't see what you changed for {} yet. Call `ready_to_check` with the notes that steps check.",
        early.join(", ")
    )
}

/// Changes single steps, and says only how those are now.
pub fn change(store: &Store, project: &str, name: &str, changes: &[Change]) -> Result<(String, Done)> {
    let old = named(store, project, name)?.0;
    let name = old.name;
    let (plan, keys) = store.change_plan(project, &name, changes, true)?;
    let count = plan.steps().count();
    let is_left = |key: &&String| !plan.answers.contains_key(*key);
    let left = plan.steps().filter(|step| is_left(&&step.key)).count();
    let mut words = format!("`{name}` is changed. It has {count} steps now, and {left} of them are left to do.\n");
    let mut linked = Vec::new();
    for (change, keys) in changes.iter().zip(&keys) {
        let steps: Vec<_> = plan.plan.steps().filter(|step| keys.contains(&step.key)).collect();
        linked.extend(steps.iter().map(|step| step.note.as_str()).filter(|id| !id.is_empty()));
        let goes_by = steps.first().map_or(change.id.trim(), |step| step.id_to_keep());
        let _ = match (change.action, keys.iter().filter(is_left).count()) {
            (Action::Add, _) => write!(words, "\n- Added `{goes_by}`."),
            (Action::Remove, _) => write!(words, "\n- Removed `{goes_by}`."),
            (Action::Version, _) => write!(words, "\n- The version is {} now.", plan.plan.version),
            (Action::Replace, 0) => write!(words, "\n- Changed `{goes_by}`. It keeps its answer."),
            (Action::Replace, open) if open < keys.len() => {
                write!(words, "\n- Changed `{goes_by}`. Left to do: {open} of its {} steps.", keys.len())
            }
            (Action::Replace, _) => write!(words, "\n- Changed `{goes_by}`. It's left to do."),
        };
    }
    words += still_over(&plan);
    let notes: Vec<_> = store.list().into_iter().filter(|it| it.project == project).collect();
    let has = |plan: &Plan, note: &Listed| plan.steps().any(|step| step.note == note.id);
    let gone = notes.iter().filter(|it| it.note.status == Status::Check && has(&old.plan, it) && !has(&plan.plan, it));
    let gone: Vec<_> = gone.map(|it| format!("`{}`", it.id)).collect();
    if !gone.is_empty() {
        let _ = write!(
            words,
            "\n\nNo step checks {} any more. If one still should, put `[note: …]` back at its end.",
            gone.join(", ")
        );
    }
    words += &too_early(&linked, &notes);
    Ok((words, Done::Changed { project: project.into(), plan: name, changes: changes.to_vec() }))
}

/// The project's plan with this name, and the names of all it has. The newest if there's no name.
fn named(store: &Store, project: &str, name: &str) -> Result<(ListedPlan, Vec<String>)> {
    let name = name.trim().trim_matches(['`', '"']);
    let mut plans: Vec<_> = store.plans().into_iter().filter(|plan| plan.project == project).collect();
    let names: Vec<_> = plans.iter().map(|plan| format!("`{}`", plan.name)).collect();
    match plans.iter().position(|plan| name.is_empty() || plan.name.eq_ignore_ascii_case(name)) {
        Some(at) => Ok((plans.swap_remove(at), names)),
        None if names.is_empty() => {
            Err(Error::said(format!("There's no test plan for {project} yet. `send_plan` makes one.")))
        }
        None => Err(Error::said(format!(
            "There's no test plan called \"{name}\" for {project}. There are {}.",
            names.join(", ")
        ))),
    }
}

/// With the plan as it is now, because the next one is made from it, or only with the ids of its steps. Also says what the
/// AI knows now.
pub fn results(store: &Store, project: &str, name: &str, without_text: bool) -> Result<(String, Done)> {
    let (plan, names) = named(store, project, name)?;
    let results = store.results(project, Some(&plan.name))?;
    let text = fs::read_to_string(&plan.file)?;
    store.told_results(project, &plan.name, &results.notes)?;
    let plan_now = if without_text {
        format!("The ids of its steps, for `change_plan`:\n\n{}", ids(&plan.plan))
    } else {
        format!("The plan as it is now:\n\n{}", text.trim())
    };
    let mut words = format!("In the person's words:\n\n{}\n\n{plan_now}\n", results.text.trim());
    if !without_text && plan.plan.steps().any(|step| step.id.is_empty() && plan.answers.contains_key(&step.key)) {
        words += "\nSome steps with an answer have no `[id: …]`. To change the words of one and keep its answer, end it with \
                  `[id: …]` and its words until now.\n";
    }
    if names.len() > 1 {
        let _ = write!(words, "\nThe plans for {project}, newest first: {}.", names.join(", "));
    }
    let seen = |id: &String| Some(Seen::of(id, &store.one(project, id).ok()?.note));
    let answers = plan.answers.iter().map(|(key, answer)| (key.clone(), (answer.verdict, answer.text.clone())));
    let told = Done::Told {
        project: project.into(),
        plan: plan.name.clone(),
        notes: results.notes.iter().filter_map(seen).collect(),
        answers: answers.collect(),
    };
    Ok((words, told))
}

/// A project with notes or with an app on the list, by its folder's name. The person may have given it another. A new
/// one is only for them to make.
pub fn known(store: &Store, named: &str) -> Result<String> {
    let named = named.trim();
    let settings = settings::look(store.root());
    let mut all = settings.projects(store.root());
    let folder = settings.folder_of(named).unwrap_or_else(|| named.into());
    if let Some(at) = all.iter().position(|name| name.eq_ignore_ascii_case(&folder)) {
        return Ok(all.swap_remove(at));
    }
    let all: Vec<_> = all.iter().map(|folder| project_name(folder, &settings)).collect();
    let all = if all.is_empty() { "none yet".into() } else { all.join(", ") };
    Err(Error::said(format!(
        "There's no project called \"{named}\" in Dogear. Its projects: {all}. The person adds one with its app, in \
         Dogear's settings or with the shortcut in that app."
    )))
}
