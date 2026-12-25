//! The test plans, for an AI: it sends one, and reads how it went.

use std::fmt::Write;
use std::fs;

use chrono::Local;

use super::pages::{AT_ONCE, project_name, start};
use crate::error::{Error, Result};
use crate::note::{Note, Status};
use crate::plan::Step;
use crate::plans::ListedPlan;
use crate::settings;
use crate::store::{Listed, Store};

pub fn send(store: &Store, project: &str, text: &str) -> Result<String> {
    let project = known(store, project)?;
    let mistakes = store.check_plan(&project, text);
    if !mistakes.is_empty() {
        let mut words = "The plan isn't saved. Put these right, and send all of it again:".to_string();
        for mistake in mistakes {
            let _ = write!(words, "\n- Line {}: {}", mistake.line, mistake.words);
        }
        return Err(Error::said(words));
    }
    let plan = store.add_plan(&project, text, Local::now())?;
    let count = plan.plan.steps().count();
    let left = plan.plan.steps().filter(|step| !plan.answers.contains_key(&step.key)).count();
    let kept = if left < count { " The others keep their answers." } else { "" };
    let mut words = format!(
        "It's in Dogear as `{}`. Steps left to do: {left} of {count}.{kept} Tell the person that it's there. \
         `read_results` says how it went.",
        plan.name
    );
    if plan.plan.branch.is_empty() {
        words += " It has no `Branch:`, so Dogear can only tell by its title that a later one is about the same work.";
    }
    let notes: Vec<_> = store.list().into_iter().filter(|it| it.project == project).collect();
    words += &about_notes(&plan, &notes);
    // One that has an answer would lose it if its words changed.
    let unwritten = |step: &&Step| !step.title.is_empty() && !plan.answers.contains_key(&step.key);
    if let Some(step) = plan.plan.steps().find(unwritten) {
        let _ = write!(
            words,
            "\n\nDogear had to take \"{}\" apart by itself. Steps like that are easier to follow with `Do:`, `Menu:`, `Wait:` \
             and `See:` on lines of their own under a short step, and each command at the end of the `Do:` it's for.",
            step.text
        );
    }
    Ok(words)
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
    let early = notes.iter().filter(|it| linked.contains(&it.id.as_str()) && it.note.fix.is_empty());
    let mut words = String::new();
    if !loose.is_empty() {
        words += "\n\nThese notes wait for the person to check them, and no step has them. If this build fixes one, put \
                  `[note: …]` with its name at the end of the step where they'd see it, and send the plan again:";
        for it in loose.iter().take(AT_ONCE) {
            let _ = write!(words, "\n- `{}`: {}", it.id, start(&it.note.text));
        }
        if loose.len() > AT_ONCE {
            let _ = write!(words, "\n- And {} more: `list_notes` with `to_check` has them all.", loose.len() - AT_ONCE);
        }
    }
    let early: Vec<_> = early.map(|it| format!("`{}`", it.id)).collect();
    if !early.is_empty() {
        let _ = write!(
            words,
            "\n\nThe person can't see what you changed for {} yet. Call `ready_to_check` for each note a step checks.",
            early.join(", ")
        );
    }
    words
}

/// What to do about a note that was just made ready to check, if there's a plan for its branch.
pub fn add_to_plan(store: &Store, project: &str, id: &str) -> Option<String> {
    let branch = store.one(project, id).ok()?.note.fix_branch;
    let plan = store.plans().into_iter().find(|plan| plan.project == project && plan.plan.branch == branch)?;
    let has_it = branch.is_empty() || plan.plan.steps().any(|step| step.note == id);
    (!has_it).then(|| {
        format!(
            " The test plan `{}` is for the same branch, and none of its steps has this note. Put `[note: {id}]` at the end \
             of the step where they'd see it, and send the plan again.",
            plan.name
        )
    })
}

/// With the plan as it is now, because the next one is made from it.
pub fn results(store: &Store, project: &str, name: &str) -> Result<String> {
    let project = known(store, project)?;
    let name = name.trim().trim_matches(['`', '"']);
    let plans: Vec<_> = store.plans().into_iter().filter(|plan| plan.project == project).collect();
    let names = plans.iter().map(|plan| format!("`{}`", plan.name)).collect::<Vec<_>>().join(", ");
    let Some(plan) = plans.iter().find(|plan| name.is_empty() || plan.name.eq_ignore_ascii_case(name)) else {
        return Err(Error::said(if plans.is_empty() {
            format!("There's no test plan for {project} yet. `send_plan` makes one.")
        } else {
            format!("There's no test plan called \"{name}\" for {project}. There are {names}.")
        }));
    };
    let results = store.results(&project, Some(&plan.name))?;
    let text = fs::read_to_string(&plan.file)?;
    store.told_results(&project, &plan.name, &results.notes)?;
    let mut words =
        format!("In the person's words:\n\n{}\n\nThe plan as it is now:\n\n{}\n", results.text.trim(), text.trim());
    if plans.len() > 1 {
        let _ = write!(words, "\nThe plans for {project}, newest first: {names}.");
    }
    Ok(words)
}

/// A project with notes or with an app on the list, by its folder's name. The person may have given it another. A new
/// one is only for them to make.
fn known(store: &Store, named: &str) -> Result<String> {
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
