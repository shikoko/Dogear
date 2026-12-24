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

use crate::capture::lock;
use crate::error::{Error, Result};
use crate::note::{Note, Status};
use crate::plan::{self, Plan, Step};
use crate::store::{Store, bin, folder_name, folders, is_plain, read as read_note, write_whole};

/// The folder in a project's folder.
const PLANS: &str = "plans";
/// Tells an agent how to write one. It's beside the plans, and isn't one.
const GUIDE: &str = "how-to-write-one";
const GUIDE_WORDS: &str = include_str!("../../docs/test-plans.md");
/// A note made this long after you last did something with a plan isn't about it.
const RECENT: Duration = Duration::from_secs(12 * 60 * 60);

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Verdict {
    Done,
    Wrong,
    /// A question you don't want to answer.
    Skipped,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Answer {
    pub verdict: Verdict,
    /// What you typed: the answer to a question, or what's wrong.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub text: String,
    /// It was in results you copied for the agent.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub told: bool,
}

/// Your answers to one plan, as they're kept.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
struct Answers {
    /// The key of the step you went to. Empty for the first that's left.
    on: String,
    steps: BTreeMap<String, Answer>,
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

fn modified(path: &Path) -> Option<SystemTime> {
    fs::metadata(path).and_then(|file| file.modified()).ok()
}

/// The answer you gave a step by answering the note it checks somewhere else.
fn answer_of(note: &Note) -> Option<Answer> {
    let answer = |verdict, text: &str| Some(Answer { verdict, text: text.to_string(), told: false });
    match note.status {
        Status::Fixed => answer(Verdict::Done, ""),
        Status::Claude if note.fix.is_empty() => {
            note.still_wrong.last().and_then(|it| answer(Verdict::Wrong, &it.text))
        }
        _ => None,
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
        found.into_iter().filter_map(|(at, project, file)| self.listed(project, file, at)).collect()
    }

    fn listed(&self, project: String, file: PathBuf, at: Option<SystemTime>) -> Option<ListedPlan> {
        let name = file.file_stem()?.to_str()?.to_string();
        let (plan, mut unreadable) = match fs::read_to_string(&file) {
            Ok(text) => (plan::read(&text), String::new()),
            Err(problem) => (Plan::default(), format!("The plan couldn't be read: {problem}")),
        };
        if unreadable.is_empty() && plan.steps().next().is_none() {
            unreadable = "There are no steps in this plan.".into();
        }
        let kept = file.with_extension("json");
        let Answers { on, mut steps, .. } = read_answers(&kept).unwrap_or_default();
        for step in plan
            .steps()
            .filter(|step| !step.note.is_empty() && !steps.contains_key(&step.key))
            .cloned()
            .collect::<Vec<_>>()
        {
            let note = self.folder(&project, &step.note).and_then(|folder| read_note(&folder)).ok();
            if let Some(answer) = note.as_ref().and_then(answer_of) {
                steps.insert(step.key, answer);
            }
        }
        let used = at.max(modified(&kept));
        let at = at.map(|at| DateTime::<Local>::from(at).to_rfc3339()).unwrap_or_default();
        let mut listed = ListedPlan { project, name, file, at, plan, on, answers: steps, unreadable, used };
        if listed.step(&listed.on).is_none() {
            listed.on = listed.next("");
        }
        Some(listed)
    }

    pub fn plan(&self, project: &str, name: &str) -> Result<ListedPlan> {
        let file = self.plan_file(project, name)?;
        let at = modified(&file);
        self.listed(project.to_string(), file, at).ok_or_else(|| Error::said("That plan isn't there any more."))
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

    /// Keeps a plan you pasted.
    pub fn add_plan(&self, project: &str, text: &str, now: DateTime<Local>) -> Result<ListedPlan> {
        let read = plan::read(text);
        if read.steps().next().is_none() {
            return Err(Error::said("There are no steps in that. Paste a plan with a list in it."));
        }
        let project = folder_name(project);
        let folder = self.plans_folder(&project);
        fs::create_dir_all(&folder)?;
        let name =
            format!("{} {}", now.format("%Y-%m-%d %H%M%S"), if read.title.is_empty() { "Pasted" } else { &read.title });
        let name = folder_name(&name);
        write_whole(&folder.join(format!("{name}.md")), text.as_bytes())?;
        self.plan(&project, &name)
    }

    /// Changes your answers to a plan, and gives it as it is after.
    fn change_answers(&self, plan: &ListedPlan, change: impl FnOnce(&mut Answers)) -> Result<()> {
        let _one = lock(&self.answering);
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
        let mut plan = self.plan(project, name)?;
        let step = plan.step(key).cloned().ok_or_else(|| Error::said("That step isn't in the plan any more."))?;
        if !step.note.is_empty() && self.folder(project, &step.note).is_ok() {
            self.answer_note(project, &step.note, answer)?;
        }
        let answer = answer.map(|(verdict, text)| Answer { verdict, text: text.trim().to_string(), told: false });
        match &answer {
            Some(answer) => plan.answers.insert(key.to_string(), answer.clone()),
            None => plan.answers.remove(key),
        };
        let next = if go_on { plan.next(key) } else { key.to_string() };
        self.change_answers(&plan, |answers| {
            match answer {
                Some(answer) => answers.steps.insert(key.to_string(), answer),
                None => answers.steps.remove(key),
            };
            answers.on = next;
        })
    }

    fn answer_note(&self, project: &str, id: &str, answer: Option<(Verdict, &str)>) -> Result<()> {
        let note = read_note(&self.folder(project, id)?)?;
        let answered = answer_of(&note);
        let same = |(verdict, text): (Verdict, &str)| {
            answered
                .as_ref()
                .is_some_and(|it| it.verdict == verdict && (verdict == Verdict::Done || it.text == text.trim()))
        };
        // One that's with Claude, or that Claude never had, isn't waiting for an answer.
        if answer.is_some_and(same) || (answered.is_none() && note.status != Status::Check) {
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

    /// The results were copied for the agent, with these notes, which are Claude's from now on.
    pub fn told_results(&self, project: &str, name: &str, notes: &[String]) -> Result<()> {
        for id in notes {
            self.give(project, id)?;
        }
        let plan = self.plan(project, name)?;
        self.change_answers(&plan, |answers| {
            // The ones you gave by answering a note are written down now, too.
            answers.steps = plan.answers.clone().into_iter().chain(std::mem::take(&mut answers.steps)).collect();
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
