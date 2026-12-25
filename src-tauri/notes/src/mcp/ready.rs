//! Puts notes in front of the person to check, as many as the AI fixed.

use std::fmt::Write;

use super::Server;
use super::inputs::ReadyToCheck;
use crate::answer::Answer;
use crate::done::{Done, Seen};
use crate::error::{Error, Result};
use crate::plans::ListedPlan;

/// A note that's ready now.
struct Ready {
    project: String,
    id: String,
    branch: String,
}

impl Server {
    /// Each note by itself: a mistake in one doesn't hold up the others.
    pub(super) fn ready(&self, asked: ReadyToCheck) -> Result<String> {
        let count = asked.notes.len();
        let (mut ready, mut wrong): (Vec<Ready>, Vec<_>) = (Vec::new(), Vec::new());
        for fixed in asked.notes {
            let named =
                |named: String| if self.cloud.is_some() { named.trim().trim_matches(['`', '"']).into() } else { named };
            let answer = Answer {
                fix: fixed.fix,
                branch: asked.branch.clone(),
                steps: asked.steps.clone(),
                version: asked.version.clone(),
                picture: named(fixed.after_picture),
                video: named(fixed.after_video),
                is_preview: fixed.is_preview,
                why_no_after: fixed.why_no_after,
            };
            let saved = self.find(&fixed.note).and_then(|(project, id)| {
                if ready.iter().any(|it| it.project == project && it.id == id) {
                    return Err(Error::said(
                        "This note is in the call twice. The first answer is saved, and not this one.",
                    ));
                }
                let (picture, video) = (self.after(&answer.picture)?, self.after(&answer.video)?);
                let here = Answer { picture, video, ..answer.clone() };
                let note = self.store.ready_to_check(&project, &id, here).map_err(|problem| self.by_name(problem))?;
                self.did(|| Done::Ready { project: project.clone(), note: Seen::of(&id, &note), answer });
                Ok(Ready { project, id, branch: note.fix_branch })
            });
            match saved {
                Ok(note) => ready.push(note),
                Err(problem) => wrong.push((fixed.note, problem)),
            }
        }
        match (&wrong[..], ready.len()) {
            ([], 0) => Err(Error::said("There are no notes in `notes`.")),
            ([(_, _)], 0) => Err(wrong.remove(0).1),
            (_, 0) => Err(Error::said(format!("None of the {count} notes is saved.{}", list(&wrong)))),
            ([], _) => Ok(in_words(&ready, &self.store.plans())),
            _ => Ok(format!(
                "{} of the {count} notes aren't saved. Put them right, and send only them again.{}\n\n{}",
                wrong.len(),
                list(&wrong),
                in_words(&ready, &self.store.plans())
            )),
        }
    }
}

pub(super) fn list(wrong: &[(String, Error)]) -> String {
    wrong.iter().map(|(note, problem)| format!("\n- `{note}`: {problem}")).collect()
}

fn in_words(ready: &[Ready], plans: &[ListedPlan]) -> String {
    let mut words = if let [_] = ready {
        "The note is now under Check this in Dogear. The person decides whether it's fixed. If it isn't, it comes back to \
         `list_notes` with what's still wrong."
            .to_string()
    } else {
        format!(
            "{} notes are now under Check this in Dogear. The person decides whether they're fixed. One that isn't comes \
             back to `list_notes` with what's still wrong.",
            ready.len()
        )
    };
    // The newest plan for the same branch. It may be about these notes, and not say so.
    let is_its = |plan: &ListedPlan, note: &Ready| plan.project == note.project && plan.plan.branch == note.branch;
    let mut left: Vec<&Ready> = ready.iter().filter(|note| !note.branch.is_empty()).collect();
    for plan in plans {
        let (its, others): (Vec<&Ready>, _) = left.into_iter().partition(|note| is_its(plan, note));
        left = others;
        // Another part of the same round can have it.
        let has = |note: &Ready| {
            plans.iter().any(|plan| is_its(plan, note) && plan.plan.steps().any(|step| step.note == note.id))
        };
        let loose: Vec<_> = its.iter().filter(|note| !has(note)).collect();
        if !loose.is_empty() {
            let _ = write!(
                words,
                "\n\nThe test plan `{}` is for the same branch, and no step has what's below. Put each at the end of the step \
                 where the person would see that fix, with `change_plan`.",
                plan.name
            );
            loose.iter().for_each(|note| words += &format!("\n- `[note: {}]`", note.id));
        }
    }
    words
}
