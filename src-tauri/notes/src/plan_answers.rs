//! Your answers to a test plan, as they're kept beside it, and which step each belongs to: the agent can write a step in
//! other words, and tie more notes to it.

use std::collections::{BTreeMap, HashSet};
use std::fs;
use std::path::Path;

use chrono::Local;
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

use crate::error::Result;
use crate::note::{Note, Status};
use crate::plan::{Plan, Step};
use crate::plan_end::Ended;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Verdict {
    #[default]
    Done,
    Wrong,
    /// A question you don't want to answer.
    Skipped,
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Answer {
    pub verdict: Verdict,
    /// What you typed: the answer to a question, or what's wrong.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub text: String,
    /// It was in results you copied for the agent.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub told: bool,
    /// The note you made there, when it was wrong.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub note: String,
    /// Why you tested it again, as the step said then. When it says something else, the step is open again.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub again: String,
    /// The version of the app that the plan was for then.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub version: String,
    /// What you said the times before, the oldest first.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub before: Vec<Answer>,
}

/// Your answers to one plan, as they're kept.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub(crate) struct Answers {
    /// The key of the step you went to. Empty for the first that's left.
    pub(crate) on: String,
    /// When you last went to a step, or answered one.
    #[serde(skip_serializing_if = "String::is_empty")]
    pub(crate) went: String,
    pub(crate) steps: BTreeMap<String, Answer>,
    /// Only if you ended the plan yourself.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) ended: Option<Ended>,
    /// The version that the plan was for when you last went past the page about it.
    #[serde(skip_serializing_if = "Option::is_none")]
    begun: Option<String>,
    /// The keys that answers had before the agent wrote their steps in another way, each with the one it has now.
    #[serde(skip_serializing_if = "BTreeMap::is_empty")]
    was: BTreeMap<String, String>,
    /// Anything else in the file is left as it is.
    #[serde(flatten)]
    extra: Map<String, Value>,
}

impl Answers {
    pub(crate) fn go_to(&mut self, key: String) {
        (self.on, self.went) = (key, Local::now().to_rfc3339());
    }

    /// You're past the page about the plan, for this version of the app.
    pub(crate) fn begin(&mut self, version: &str) {
        self.begun = Some(version.to_string());
    }

    /// Answers from before Dogear kept that say it too.
    pub(crate) fn has_begun(&self, version: &str) -> bool {
        self.begun.as_ref().map_or(!self.on.is_empty() || !self.steps.is_empty(), |begun| begun == version)
    }

    pub(crate) fn read(file: &Path) -> Result<Self> {
        let text = fs::read_to_string(file)?;
        Ok(serde_json::from_str(text.trim_start_matches('\u{feff}'))?)
    }

    /// Puts every answer under the key its step has now. True if one was somewhere else. `note` reads one of the notes that
    /// a step checks.
    pub(crate) fn follow(&mut self, plan: &Plan, note: impl Fn(&str) -> Option<Note>) -> bool {
        let steps: Vec<&Step> = plan.steps().collect();
        let now: HashSet<&str> = steps.iter().map(|step| step.key.as_str()).collect();
        let mut moved = false;
        for (at, step) in steps.iter().enumerate().filter(|(_, step)| !step.key.is_empty()) {
            if self.steps.contains_key(&step.key) {
                continue;
            }
            let left = |key: &&String| self.steps.contains_key(*key) && !now.contains(key.as_str());
            let own = step.was.iter().chain(self.was.get(&step.key)).find(left);
            let from = own.or_else(|| {
                // It was one step, and now there's one for each note. The answer is about one of them.
                let whole = step.whole.iter().find(left)?;
                let first = (at + 1).checked_sub(step.turn)?;
                let notes: Vec<_> = steps[first..].iter().take(step.of).map(|step| step.note.as_str()).collect();
                (about(&self.steps[whole], &notes, &note) + 1 == step.turn).then_some(whole)
            });
            if let Some(from) = from.cloned() {
                self.rename(&from, &step.key);
                moved = true;
            }
        }
        moved
    }

    fn rename(&mut self, from: &str, to: &str) {
        if let Some(answer) = self.steps.remove(from) {
            self.steps.insert(to.to_string(), answer);
        }
        if self.on == from {
            self.on = to.to_string();
        }
        self.was.values_mut().filter(|now| *now == from).for_each(|now| *now = to.to_string());
        self.was.insert(from.to_string(), to.to_string());
        self.was.remove(to);
    }

    /// The other keys this step had.
    pub(crate) fn had<'a>(&'a self, key: &'a str) -> impl Iterator<Item = &'a String> {
        self.was.iter().filter(move |(_, now)| *now == key).map(|(old, _)| old)
    }
}

/// Which of these notes an answer was about: the one you made there, or the one that says the same. If none does, the first.
fn about(said: &Answer, notes: &[&str], read: impl Fn(&str) -> Option<Note>) -> usize {
    let says = |note: &Note| {
        let now = answer_of(note).is_some_and(|answer| is_same(answer, (said.verdict, &said.text)));
        now || (said.verdict == Verdict::Wrong && note.still_wrong.iter().any(|again| again.text == said.text))
    };
    let own = notes.iter().position(|id| *id == said.note);
    own.or_else(|| notes.iter().position(|id| read(id).is_some_and(|note| says(&note)))).unwrap_or_default()
}

/// The answer a note gives the step it belongs to.
pub(crate) fn answer_of(note: &Note) -> Option<(Verdict, &str)> {
    match note.status {
        Status::Fixed => Some((Verdict::Done, "")),
        Status::Claude if note.fix.is_empty() => note.still_wrong.last().map(|it| (Verdict::Wrong, it.text.as_str())),
        _ => None,
    }
}

pub(crate) fn is_same(answer: (Verdict, &str), other: (Verdict, &str)) -> bool {
    answer.0 == other.0 && (answer.0 == Verdict::Done || answer.1 == other.1)
}

/// The answer a step has now, from what you said and from its note, which you may have answered somewhere else. None if
/// it has none, or has to be tested again: the agent wrote why, or says that the note is fixed.
pub(crate) fn stands(step: &Step, said: Option<&Answer>, note: Option<&Note>) -> Option<Answer> {
    if said.is_some_and(|said| !step.again.is_empty() && said.again != step.again) {
        return None;
    }
    let from_note = note.filter(|_| said.is_none_or(|said| said.verdict != Verdict::Skipped));
    if from_note.is_some_and(|note| note.status == Status::Check) {
        return None;
    }
    let answer = match from_note.and_then(answer_of) {
        Some(answer) if said.is_none_or(|said| !is_same(answer, (said.verdict, &said.text))) => {
            let (verdict, text) = (answer.0, answer.1.to_string());
            Some(Answer { verdict, text, told: false, ..said.cloned().unwrap_or_default() })
        }
        _ => said.cloned(),
    };
    // It may ask something since you said it.
    answer.filter(|answer| step.is_answered_by(answer.verdict, &answer.text))
}

#[cfg(test)]
#[path = "plan_answers_tests.rs"]
mod tests;
