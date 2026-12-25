//! Changes single steps of a test plan, and leaves its other lines as they are. All the changes of a call go in, or none
//! do. A step that's changed is still the same one, so it keeps its answer.

use std::fs;
use std::ops::Range;

use rmcp::schemars;
use serde::{Deserialize, Serialize};

use crate::error::{Error, Result};
use crate::plan::{self, Line, Plan, Section, Step, line};
use crate::plan_check::{Mistake, mistakes};
use crate::plan_draft::Draft;
use crate::plan_keys::{by_words, normal};
use crate::plan_step::own_id;
use crate::plans::ListedPlan;
use crate::store::{Store, write_whole};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[serde(rename_all = "snake_case")]
#[schemars(crate = "rmcp::schemars", inline)]
pub enum Action {
    Replace,
    Add,
    Remove,
    Version,
}

/// One change to a test plan.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema)]
#[schemars(crate = "rmcp::schemars", inline)]
pub struct Change {
    pub action: Action,
    /// To replace or remove: the step's own `[id: …]`, or its words if it has none.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub id: String,
    /// To replace or add: all of the step, with the lines under it.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub step: String,
    /// To add: the id of the step that it comes after.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub after: String,
    /// To add at the end of a section, instead of `after`: the section's name.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub section: String,
    /// The new version, for the plan's `Version:` line.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub version: String,
}

/// What's wrong with a change, and in which line of its step, from 1. 0 if it's not about a line.
type Wrong = Vec<Mistake>;

fn wrong(words: impl Into<String>) -> Wrong {
    vec![Mistake { line: 0, words: words.into() }]
}

impl Store {
    /// Makes these changes to a plan, as it is at this moment. Gives the plan as it is after, and for each change the keys
    /// of the steps that it wrote. `check` also looks for mistakes that only the project's notes can show.
    pub fn change_plan(
        &self,
        project: &str,
        name: &str,
        changes: &[Change],
        check: bool,
    ) -> Result<(ListedPlan, Vec<Vec<String>>)> {
        let old = self.plan(project, name)?;
        // The plan still says which step an answer is for.
        self.settle(&old)?;
        let draft = {
            // It's written by way of a file with the same name as the answers', and nobody else changes it meanwhile.
            let _turn = self.turn_to_answer();
            let before = fs::read_to_string(&old.file)?;
            let draft = changed(&before, changes)?;
            let after = draft.text();
            if check {
                let had: Vec<_> = self.check_plan(project, &before).into_iter().map(|it| seen(&before, it)).collect();
                let new =
                    self.check_plan(project, &after).into_iter().filter_map(|it| new_mistake(&draft, &after, it, &had));
                let new: Vec<_> = new.collect();
                if !new.is_empty() {
                    return Err(nothing_changed(&new));
                }
            }
            write_whole(&old.file, after.as_bytes())?;
            draft
        };
        let written = |change: usize| {
            let own = |step: &&Step| draft.by(step.lines.start).is_some_and(|by| by.0 == change);
            draft.plan.steps().filter(own).map(|step| step.key.clone()).collect()
        };
        Ok((self.plan(project, name)?, (0..changes.len()).map(written).collect()))
    }
}

/// The plan with all the changes in it. Every change that can't be made is in the error, and not only the first.
fn changed(text: &str, changes: &[Change]) -> Result<Draft> {
    if changes.is_empty() {
        return Err(Error::said("There are no changes in `changes`."));
    }
    let mut draft = Draft::new(text);
    let mut found = Vec::new();
    for (at, change) in changes.iter().enumerate() {
        if let Err(wrong) = make(&mut draft, at, change) {
            found.extend(wrong.iter().map(|it| in_words(at, it)));
        }
    }
    if !found.is_empty() {
        let plan = plan::read(text);
        let is_lost = |named: &String| !named.is_empty() && find(&plan, named).is_none();
        if changes.iter().any(|change| is_lost(&change.id) || is_lost(&change.after)) {
            let last = found.len() - 1;
            found[last] += &format!("\n\nThe steps in the plan:\n{}", ids(&plan));
        }
        return Err(nothing_changed(&found));
    }
    draft.tidy();
    if draft.plan.steps().next().is_none() {
        return Err(Error::said("Nothing is changed, because there would be no steps left in the plan."));
    }
    Ok(draft)
}

fn nothing_changed(why: &[String]) -> Error {
    Error::said(format!("Nothing is changed. Put these right, and send all the changes again:\n- {}", why.join("\n- ")))
}

fn in_words(change: usize, wrong: &Mistake) -> String {
    let line = if wrong.line == 0 { String::new() } else { format!(", line {}", wrong.line) };
    format!("Change {}{line}: {}", change + 1, wrong.words)
}

/// A mistake with its line in words, as lines move.
fn seen(text: &str, mistake: Mistake) -> (String, String) {
    (text.lines().nth(mistake.line.saturating_sub(1)).unwrap_or_default().trim().to_string(), mistake.words)
}

/// A mistake in words, by the change that made it. None if the plan had it before.
fn new_mistake(draft: &Draft, text: &str, mistake: Mistake, had: &[(String, String)]) -> Option<String> {
    if let Some((change, line)) = draft.by(mistake.line.saturating_sub(1)) {
        return Some(in_words(change, &Mistake { line: line + 1, ..mistake }));
    }
    let new = seen(text, mistake);
    (!had.contains(&new)).then(|| format!("At \"{}\" in the plan: {}", new.0, new.1))
}

fn make(draft: &mut Draft, at: usize, change: &Change) -> std::result::Result<(), Wrong> {
    let fits = match change.action {
        Action::Replace => {
            let new = one_step(&change.step)?;
            let old = named(&draft.plan, &change.id, "id")?.clone();
            let id = old.id_to_keep();
            if !new.id.is_empty() && normal(&new.id) != normal(id) {
                return Err(wrong(format!(
                    "This step goes by \"{id}\". Leave its `[id: …]` out, or write that in it, and it keeps its answer. If \
                     it's another step, remove this one and add that."
                )));
            }
            // Without its id it would be another step, and without the other it wouldn't be to test again any more.
            let mut marks = String::new();
            if new.id.is_empty() && (!old.id.is_empty() || by_words(&new) != id) {
                marks += &format!(" [id: {id}]");
            }
            if new.again.is_empty() && !old.again.is_empty() {
                marks += &format!(" [again: {}]", old.again);
            }
            draft.put_step(at, old.lines.clone(), old.lines.start, (&change.step, &new), &marks)
        }
        Action::Add => {
            let new = one_step(&change.step)?;
            if new.id.is_empty() {
                return Err(wrong("End the new step with an `[id: …]` of its own, so that you can change it later."));
            }
            if find(&draft.plan, &new.id).is_some() {
                return Err(wrong(format!(
                    "The plan already has a step that goes by \"{}\". Replace that one, or give this one another id.",
                    new.id
                )));
            }
            let beside = place_for(&draft.plan, change)?;
            draft.put_step(at, beside.end..beside.end, beside.start, (&change.step, &new), "")
        }
        Action::Remove => {
            let step = named(&draft.plan, &change.id, "id")?.clone();
            draft.take_out(&step)
        }
        Action::Version => {
            let version = change.version.trim();
            if version.is_empty() || version.contains(char::is_whitespace) {
                return Err(wrong("Write the app's new version in `version`, and nothing else."));
            }
            draft.put_version(at, version)
        }
    };
    let words =
        "This plan is written in a way that Dogear can't change a step at a time. Send all of it with `send_plan`.";
    if fits { Ok(()) } else { Err(wrong(words)) }
}

/// The lines that a new step goes after: those of a step, or of a section that has none.
fn place_for(plan: &Plan, change: &Change) -> std::result::Result<Range<usize>, Wrong> {
    if !change.after.trim().is_empty() {
        return named(plan, &change.after, "after").map(|step| step.lines.clone());
    }
    let name = normal(&change.section);
    if name.is_empty() {
        return Err(wrong("Say where it goes: `after` which step, or at the end of which `section`."));
    }
    let section = plan.sections.iter().find(|section| normal(name_of(section)) == name);
    section.map(|it| it.steps.last().map_or(&it.lines, |step| &step.lines).clone()).ok_or_else(|| {
        let names: Vec<_> = plan.sections.iter().map(|it| format!("\"{}\"", name_of(it))).collect();
        wrong(format!(
            "The plan has no section called \"{}\". It has {}. `send_plan` can add one.",
            change.section.trim(),
            names.join(", ")
        ))
    })
}

/// The step that goes by this. `field` is where the change says it.
fn named<'a>(plan: &'a Plan, id: &str, field: &str) -> std::result::Result<&'a Step, Wrong> {
    if id.trim().is_empty() {
        return Err(wrong(format!("Say which step in `{field}`.")));
    }
    find(plan, id).ok_or_else(|| wrong(format!("The plan has no step that goes by \"{}\".", id.trim())))
}

/// The step that goes by this id, or by these words if it has none.
fn find<'a>(plan: &'a Plan, named: &str) -> Option<&'a Step> {
    // It can be written as it is in the plan.
    let own = own_id(named).1;
    let named = if own.is_empty() { named.trim() } else { &own };
    let is_it = |name: &str| name == named || name == normal(named);
    let was = |step: &&Step| if step.whole.is_empty() { &step.was } else { &step.whole }.iter().any(|it| is_it(it));
    plan.steps().find(|step| is_it(step.id_to_keep())).or_else(|| plan.steps().find(was))
}

/// Reads the one step that a change has.
fn one_step(text: &str) -> std::result::Result<Step, Wrong> {
    if text.trim().is_empty() {
        return Err(wrong("Write the whole step in `step`."));
    }
    let found = mistakes(text);
    if !found.is_empty() {
        return Err(found);
    }
    let plan = plan::read_all(text);
    let is_item = |step: &&Step| {
        text.lines().nth(step.lines.start).is_some_and(|it| matches!(line(it), Line::Bullet(_) | Line::Numbered(_)))
    };
    let Some(step) = plan.steps().next().filter(is_item) else { return Err(wrong("Start the step with \"- \".")) };
    let other = text.lines().enumerate().find(|(at, line)| !line.trim().is_empty() && !step.lines.contains(at));
    other.map_or(Ok(step.clone()), |(at, _)| {
        let words = "This isn't part of the step. Give each step a change of its own.".into();
        Err(vec![Mistake { line: at + 1, words }])
    })
}

/// The results call the ones without a heading that, too.
fn name_of(section: &Section) -> &str {
    if section.name.is_empty() { "Steps" } else { &section.name }
}

/// What each step goes by, a line for each section.
pub(crate) fn ids(plan: &Plan) -> String {
    let mut lines = Vec::new();
    for section in plan.sections.iter().filter(|section| !section.steps.is_empty()) {
        let mut words = format!("- {}:", name_of(section));
        let mut last = None;
        // Steps that come from the same item have the same.
        for step in section.steps.iter().filter(|step| last.replace(step.lines.start) != Some(step.lines.start)) {
            words += &format!(" [id: {}]", step.id_to_keep());
        }
        lines.push(words);
    }
    lines.join("\n")
}

#[cfg(test)]
#[path = "plan_change_tests.rs"]
mod tests;
