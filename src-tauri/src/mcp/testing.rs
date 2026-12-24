//! The test plans, for an AI: it sends one, and reads how it went.

use std::fmt::Write;
use std::fs;

use chrono::Local;

use crate::error::{Error, Result};
use crate::settings;
use crate::store::{Store, folder_name, folders};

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
    Ok(words)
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

/// A project with notes or with an app on the list, as Dogear writes it. A new one is only for the person to make.
fn known(store: &Store, named: &str) -> Result<String> {
    let named = named.trim();
    let apps = settings::look(store.root()).apps.into_iter().map(|app| folder_name(&app.project));
    // The ones with a dot are Dogear's own.
    let noted = folders(store.root()).into_iter().map(|(name, _)| name).filter(|name| !name.starts_with('.'));
    let mut all: Vec<_> = noted.chain(apps).collect();
    all.sort_unstable();
    all.dedup();
    if let Some(at) = all.iter().position(|name| name.eq_ignore_ascii_case(named)) {
        return Ok(all.swap_remove(at));
    }
    let all = if all.is_empty() { "none yet".into() } else { all.join(", ") };
    Err(Error::said(format!(
        "There's no project called \"{named}\" in Dogear. Its projects: {all}. The person adds one with its app, in \
         Dogear's settings or with the shortcut in that app."
    )))
}
