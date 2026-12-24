//! The test plans on disk. Your coding agent writes one as `plans/<name>.md` in a project's folder, or you paste it, and
//! Dogear keeps your answers beside it in `plans/<name>.json`. So neither ever writes over the other.

use std::collections::{BTreeMap, HashSet};
use std::fs;
use std::hash::{DefaultHasher, Hash, Hasher};
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

use chrono::{DateTime, Local};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

use crate::error::{Error, Result};
use crate::note::{Note, Status};
use crate::plan::{self, Plan, Step};
use crate::store::{Listed, Store, bin, folder_name, folders, is_plain, read as read_note, write_whole};

/// The folder in a project's folder.
const PLANS: &str = "plans";
/// Tells an agent how to write one. It's beside the plans, and isn't one.
const GUIDE: &str = "how-to-write-one";
const GUIDE_WORDS: &str = include_str!("../../docs/test-plans.md");
/// A note made this long after you last did something with a plan isn't about it.
const RECENT: Duration = Duration::from_secs(12 * 60 * 60);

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
    on: String,
    pub(crate) steps: BTreeMap<String, Answer>,
    /// Anything else in the file is left as it is.
    #[serde(flatten)]
    extra: Map<String, Value>,
}

/// A plan, your answers, and where it is.
#[derive(Clone, Debug, Serialize)]
pub struct ListedPlan {
    pub project: String,
    /// Its file's name, without the ending.
    pub name: String,
    pub file: PathBuf,
    /// When it was written.
    pub at: String,
    #[serde(flatten)]
    pub plan: Plan,
    /// The key of the step you're on. Empty at the end.
    pub on: String,
    pub answers: BTreeMap<String, Answer>,
    /// What you said last time about steps that have to be tested again. They have no answer now.
    pub before: BTreeMap<String, Answer>,
    /// Why there are no steps, if the file can't be read.
    pub unreadable: String,
    #[serde(skip)]
    used: Option<SystemTime>,
}

impl ListedPlan {
    pub fn step(&self, key: &str) -> Option<&Step> {
        self.plan.steps().find(|step| step.key == key)
    }

    /// The first step without an answer after this one, or the first of all. Empty if there's none left.
    fn next(&self, key: &str) -> String {
        let left = |step: &&Step| !self.answers.contains_key(&step.key);
        let after = self.plan.steps().skip_while(|step| step.key != key).skip(1).find(left);
        after.or_else(|| self.plan.steps().find(left)).map(|step| step.key.clone()).unwrap_or_default()
    }

    /// There's something left to do, or to tell the agent.
    pub fn is_live(&self) -> bool {
        self.plan.steps().any(|step| self.answers.get(&step.key).is_none_or(|answer| !answer.told))
    }

    /// "Step 10 of 13"
    pub fn place(&self, key: &str) -> String {
        let at = self.plan.steps().position(|step| step.key == key).map_or(0, |at| at + 1);
        format!("Step {at} of {}", self.plan.steps().count())
    }

    fn used_lately(&self) -> bool {
        self.used.and_then(|used| used.elapsed().ok()).is_none_or(|ago| ago < RECENT)
    }
}

/// Where what's wrong at a step was written down.
pub enum Wrong {
    New(Box<Listed>),
    /// The id of the note the step checks.
    SentBack(String),
}

fn modified(path: &Path) -> Option<SystemTime> {
    fs::metadata(path).and_then(|file| file.modified()).ok()
}

/// The answer a note gives the step it belongs to.
fn answer_of(note: &Note) -> Option<(Verdict, &str)> {
    match note.status {
        Status::Fixed => Some((Verdict::Done, "")),
        Status::Claude if note.fix.is_empty() => note.still_wrong.last().map(|it| (Verdict::Wrong, it.text.as_str())),
        _ => None,
    }
}

fn is_same(answer: (Verdict, &str), other: (Verdict, &str)) -> bool {
    answer.0 == other.0 && (answer.0 == Verdict::Done || answer.1 == other.1)
}

/// The answer a step has now, from what you said and from its note, which you may have answered somewhere else. None if
/// it has none, or has to be tested again: the agent wrote why, or says that the note is fixed.
fn stands(step: &Step, said: Option<&Answer>, note: Option<&Note>) -> Option<Answer> {
    if said.is_some_and(|said| !step.again.is_empty() && said.again != step.again) {
        return None;
    }
    let from_note = note.filter(|_| said.is_none_or(|said| said.verdict != Verdict::Skipped));
    if from_note.is_some_and(|note| note.status == Status::Check) {
        return None;
    }
    match from_note.and_then(answer_of) {
        Some(answer) if said.is_none_or(|said| !is_same(answer, (said.verdict, &said.text))) => {
            let (verdict, text) = (answer.0, answer.1.to_string());
            Some(Answer { verdict, text, told: false, ..said.cloned().unwrap_or_default() })
        }
        _ => said.cloned(),
    }
}

/// Two plans for the same work: the same branch, or the same title if one doesn't say its branch.
fn same_work(one: &Plan, other: &Plan) -> bool {
    if !one.branch.is_empty() && !other.branch.is_empty() {
        one.branch == other.branch
    } else {
        !one.title.is_empty() && one.title.to_lowercase() == other.title.to_lowercase()
    }
}

impl Store {
    fn plans_folder(&self, project: &str) -> PathBuf {
        self.root().join(project).join(PLANS)
    }

    /// The plan's file, making sure it is one: these names come from the window.
    fn plan_file(&self, project: &str, name: &str) -> Result<PathBuf> {
        let file = self.plans_folder(project).join(format!("{name}.md"));
        if is_plain(project) && is_plain(name) && name != GUIDE && file.is_file() {
            Ok(file)
        } else {
            Err(Error::said("That plan isn't there any more."))
        }
    }

    /// Every plan, the newest first. A project's newest is the one being tested.
    pub fn plans(&self) -> Vec<ListedPlan> {
        let mut found: Vec<_> = folders(self.root())
            .into_iter()
            .flat_map(|(project, folder)| {
                let files = plan_files(&folder.join(PLANS));
                files.into_iter().map(move |file| (modified(&file), project.clone(), file))
            })
            .collect();
        found.sort_by(|a, b| b.cmp(a));
        found.into_iter().filter_map(|(at, project, file)| self.listed_plan(project, file, at)).collect()
    }

    fn listed_plan(&self, project: String, file: PathBuf, at: Option<SystemTime>) -> Option<ListedPlan> {
        let name = file.file_stem()?.to_str()?.to_string();
        let (mut plan, mut unreadable) = match fs::read_to_string(&file) {
            Ok(text) => (plan::read(&text), String::new()),
            Err(problem) => (Plan::default(), format!("The plan couldn't be read: {problem}")),
        };
        if unreadable.is_empty() && plan.steps().next().is_none() {
            unreadable = "There are no steps in this plan.".into();
        }
        let kept = file.with_extension("json");
        let Answers { on, steps: said, .. } = read_answers(&kept).unwrap_or_default();
        let (mut answers, mut before) = (BTreeMap::new(), BTreeMap::new());
        for step in plan.sections.iter_mut().flat_map(|section| &mut section.steps) {
            let said = said.get(&step.key);
            // The note you made there is the one it checks from then on.
            if step.note.is_empty() {
                step.note = said.map(|said| said.note.clone()).unwrap_or_default();
            }
            let note = self.folder(&project, &step.note).and_then(|folder| read_note(&folder)).ok();
            if let Some(answer) = stands(step, said, note.as_ref()) {
                answers.insert(step.key.clone(), answer);
            } else if let Some(said) = said {
                before.insert(step.key.clone(), said.clone());
            }
        }
        let answered = modified(&kept);
        let used = at.max(answered);
        // Something to test again, since you last did anything, comes before whatever you were at.
        let news = !before.is_empty() && at > answered;
        let at = at.map(|at| DateTime::<Local>::from(at).to_rfc3339()).unwrap_or_default();
        let mut listed = ListedPlan { project, name, file, at, plan, on, answers, before, unreadable, used };
        if news || listed.step(&listed.on).is_none() {
            listed.on = listed.next("");
        }
        Some(listed)
    }

    pub fn plan(&self, project: &str, name: &str) -> Result<ListedPlan> {
        let file = self.plan_file(project, name)?;
        let at = modified(&file);
        self.listed_plan(project.to_string(), file, at).ok_or_else(|| Error::said("That plan isn't there any more."))
    }

    /// The plan to show for this project: its newest, or the newest of all if it has none to test.
    pub fn live_plan(&self, project: Option<&str>) -> Option<ListedPlan> {
        let mut seen = HashSet::new();
        let mut newest: Vec<_> = self.plans();
        newest.retain(|plan| seen.insert(plan.project.clone()) && plan.is_live());
        let own = newest.iter().position(|plan| Some(plan.project.as_str()) == project);
        (own.is_some() || !newest.is_empty()).then(|| newest.swap_remove(own.unwrap_or_default()))
    }

    /// The plan a note made now in this project is probably about, and the step you're on.
    pub fn testing(&self, project: &str) -> Option<(ListedPlan, Step)> {
        let plan = self.live_plan(Some(project)).filter(|plan| plan.project == project && plan.used_lately())?;
        let step = plan.step(&plan.on)?.clone();
        Some((plan, step))
    }

    /// Keeps a plan you pasted. One for the same work as another takes its place, and the steps that are in both keep
    /// their answers.
    pub fn add_plan(&self, project: &str, text: &str, now: DateTime<Local>) -> Result<ListedPlan> {
        let new = plan::read(text);
        if new.steps().next().is_none() {
            return Err(Error::said("There are no steps in that. Paste a plan with a list in it."));
        }
        let project = folder_name(project);
        let folder = self.plans_folder(&project);
        fs::create_dir_all(&folder)?;
        let old = self.plans().into_iter().find(|old| old.project == project && same_work(&old.plan, &new));
        // A finished one that has nothing in common with it stays as it is.
        let goes_on =
            |old: &ListedPlan| old.is_live() || old.plan.steps().any(|it| new.steps().any(|new| new.key == it.key));
        let name = old.filter(goes_on).map_or_else(|| free_name(&folder, &new, now), |old| old.name);
        write_whole(&folder.join(format!("{name}.md")), text.as_bytes())?;
        self.plan(&project, &name)
    }

    /// Changes your answers to a plan, and gives it as it is after.
    pub(crate) fn change_answers(&self, plan: &ListedPlan, change: impl FnOnce(&mut Answers)) -> Result<()> {
        let _turn = self.turn_to_answer();
        let kept = plan.file.with_extension("json");
        // A file that's there and can't be read is never written over.
        let mut answers = if kept.exists() { read_answers(&kept)? } else { Answers::default() };
        change(&mut answers);
        write_whole(&kept, &serde_json::to_vec_pretty(&answers)?)
    }

    /// Goes to a step. Empty for the first that's left, or the end.
    pub fn go_to_step(&self, project: &str, name: &str, key: &str) -> Result<()> {
        let plan = self.plan(project, name)?;
        self.change_answers(&plan, |answers| answers.on = key.to_string())
    }

    /// Answers a step, or takes the answer back, and goes on to the next one if `go_on`. If the step checks a note that
    /// waits for your answer, it's the note's answer too.
    pub fn answer_step(
        &self,
        project: &str,
        name: &str,
        key: &str,
        answer: Option<(Verdict, &str)>,
        go_on: bool,
    ) -> Result<()> {
        self.answer(project, name, key, answer.map(|(verdict, text)| (verdict, text, "")), go_on)
    }

    /// The same, with the note that was just made there, if there is one.
    fn answer(
        &self,
        project: &str,
        name: &str,
        key: &str,
        answer: Option<(Verdict, &str, &str)>,
        go_on: bool,
    ) -> Result<()> {
        let mut plan = self.plan(project, name)?;
        let step = plan.step(key).cloned().ok_or_else(|| Error::said("That step isn't in the plan any more."))?;
        if self.folder(project, &step.note).is_ok() {
            self.answer_note(project, &step.note, answer.map(|(verdict, text, _)| (verdict, text)))?;
        }
        let test_again = plan.before.contains_key(key);
        // Only which step is next depends on this one.
        match answer {
            Some(_) => drop(plan.answers.insert(key.to_string(), Answer::default())),
            None => drop(plan.answers.remove(key)),
        }
        self.change_answers(&plan, |answers| {
            if go_on {
                answers.on = plan.next(key);
            }
            let mut last = answers.steps.remove(key).unwrap_or_default();
            let mut before = std::mem::take(&mut last.before);
            let new = answer.map(|(verdict, text, note)| {
                let note = if note.is_empty() { last.note.clone() } else { note.to_string() };
                if test_again {
                    before.push(last);
                }
                let (text, version) = (text.trim().to_string(), plan.plan.version.clone());
                let before = std::mem::take(&mut before);
                Answer { verdict, text, told: false, note, again: step.again, version, before }
            });
            // Taken back, it says again what you said the time before, and the step is as open as it was.
            let new = new.or_else(|| before.pop().map(|last| Answer { before, ..last }));
            new.map(|new| answers.steps.insert(key.to_string(), new));
        })
    }

    fn answer_note(&self, project: &str, id: &str, answer: Option<(Verdict, &str)>) -> Result<()> {
        let note = read_note(&self.folder(project, id)?)?;
        let answered = answer_of(&note);
        let same = answer.zip(answered).is_some_and(|((verdict, text), it)| is_same((verdict, text.trim()), it));
        // One that's with Claude, or that Claude never had, isn't waiting for an answer.
        if same || (answered.is_none() && note.status != Status::Check) {
            return Ok(());
        }
        if answered.is_some() {
            self.check_again(project, id)?;
        }
        match answer {
            Some((Verdict::Done, _)) => self.close(project, id),
            Some((Verdict::Wrong, text)) => self.send_back(project, id, text.trim()),
            Some((Verdict::Skipped, _)) | None => Ok(()),
        }
    }

    /// The note this step checks, if it can be sent back with what's wrong now.
    pub fn note_to_send_back(&self, project: &str, step: &Step) -> Option<String> {
        let note = self.folder(project, &step.note).and_then(|folder| read_note(&folder)).ok()?;
        (note.status == Status::Check || answer_of(&note).is_some()).then(|| step.note.clone())
    }

    /// Says what's wrong at a step. If the step checks a note, that one is sent back and its id returned. If not, this is
    /// a new note.
    pub fn wrong_at(&self, project: &str, name: &str, key: &str, note: &Note, now: DateTime<Local>) -> Result<Wrong> {
        let plan = self.plan(project, name)?;
        let step = plan.step(key).ok_or_else(|| Error::said("That step isn't in the plan any more."))?;
        if let Some(id) = self.note_to_send_back(project, step) {
            self.answer_step(project, name, key, Some((Verdict::Wrong, &note.text)), true)?;
            return Ok(Wrong::SentBack(id));
        }
        let note = Note { plan: name.to_string(), step: key.to_string(), ..note.clone() };
        let made = self.create(project, &note, now)?;
        // The words are safe in the note, which also says which step they're about.
        let _ = self.answer(project, name, key, Some((Verdict::Wrong, &note.text, &made.id)), true);
        Ok(Wrong::New(Box::new(made)))
    }

    /// The results were copied for the agent, with these notes, which are Claude's from now on.
    pub fn told_results(&self, project: &str, name: &str, notes: &[String]) -> Result<()> {
        for id in notes {
            self.give(project, id)?;
        }
        let plan = self.plan(project, name)?;
        self.change_answers(&plan, |answers| {
            // The ones you gave by answering a note are written down now, too.
            answers.steps.extend(plan.answers.clone());
            answers.steps.values_mut().for_each(|answer| answer.told = true);
        })
    }

    /// To the Recycle Bin, with your answers.
    pub fn bin_plan(&self, project: &str, name: &str) -> Result<()> {
        let file = self.plan_file(project, name)?;
        bin(&file)?;
        let kept = file.with_extension("json");
        if kept.exists() { bin(&kept) } else { Ok(()) }
    }

    /// Puts how to write a plan beside the project's plans, and says where. An older version of Dogear may have
    /// written another one.
    pub fn plan_guide(&self, project: &str) -> Result<PathBuf> {
        let folder = self.plans_folder(&folder_name(project));
        write_guide(&folder)
    }

    /// Changes when any plan, or an answer to one, does.
    pub fn plans_stamp(&self) -> u64 {
        let mut hasher = DefaultHasher::new();
        for (_, folder) in folders(self.root()) {
            for file in plan_files(&folder.join(PLANS)) {
                let answers = file.with_extension("json");
                (modified(&file), modified(&answers), file).hash(&mut hasher);
            }
        }
        hasher.finish()
    }
}

/// `folder` is where the plans are.
fn write_guide(folder: &Path) -> Result<PathBuf> {
    let file = folder.join(format!("{GUIDE}.md"));
    if fs::read_to_string(&file).ok().as_deref() != Some(GUIDE_WORDS) {
        fs::create_dir_all(folder)?;
        write_whole(&file, GUIDE_WORDS.as_bytes())?;
    }
    Ok(file)
}

/// The same, from a note's folder: its note.md says where it is.
pub fn write_guide_beside(note: &Path) -> Result<PathBuf> {
    write_guide(&note.parent().unwrap_or(note).join(PLANS))
}

/// A plan for a branch is named after it, as an agent names it.
fn free_name(folder: &Path, plan: &Plan, now: DateTime<Local>) -> String {
    let branch = folder_name(&plan.branch.replace(['/', '\\'], "-"));
    if !plan.branch.is_empty() && !folder.join(format!("{branch}.md")).exists() {
        return branch;
    }
    let title = if plan.title.is_empty() { "Pasted" } else { &plan.title };
    folder_name(&format!("{} {title}", now.format("%Y-%m-%d %H%M%S")))
}

fn plan_files(folder: &Path) -> Vec<PathBuf> {
    let Ok(entries) = fs::read_dir(folder) else { return Vec::new() };
    let is_plan = |file: &PathBuf| {
        let ending = file.extension().is_some_and(|ending| ending.eq_ignore_ascii_case("md"));
        ending && file.is_file() && file.file_stem().is_some_and(|name| name != GUIDE)
    };
    entries.flatten().map(|entry| entry.path()).filter(is_plan).collect()
}

fn read_answers(file: &Path) -> Result<Answers> {
    let text = fs::read_to_string(file)?;
    Ok(serde_json::from_str(text.trim_start_matches('\u{feff}'))?)
}

#[cfg(test)]
#[path = "plans_tests.rs"]
mod tests;
