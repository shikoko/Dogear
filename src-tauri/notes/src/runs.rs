//! What became of the commands you ran from a test plan. It's kept beside the plan, in `plans/<name>.printed`: `runs.json`,
//! and a text file for what each one printed.

use std::collections::BTreeSet;
use std::fs::{self, File};
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::error::{Error, Result};
use crate::plan::Step;
use crate::plan_parts::What;
use crate::printed::Line;
use crate::run_words::away;
use crate::store::{Store, folders, write_whole};

const RUNS: &str = "runs.json";
/// What the folder's name ends in, after the plan's.
const PRINTED: &str = "printed";

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum State {
    Running,
    Worked,
    Failed,
    /// You stopped it, or Dogear was closed.
    #[default]
    Stopped,
}

/// The last time you ran a step's command.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Run {
    /// Names its file: "2.txt".
    pub number: u32,
    /// The key of the step.
    pub step: String,
    pub command: String,
    /// Why the step had to be tested again then. If it says something else now, this is about an older build.
    pub again: String,
    pub folder: String,
    pub branch: String,
    pub at: String,
    pub state: State,
    /// What it ended with, if it ended by itself.
    pub code: Option<i32>,
    pub seconds: u64,
    pub lines: usize,
    /// The numbers of the lines that say error.
    pub errors: Vec<usize>,
    /// The lines to show first.
    pub excerpt: Vec<Line>,
    /// Only in the cloud copy, where what it printed isn't: how it went, as your agent is told it.
    #[serde(skip_serializing_if = "String::is_empty")]
    pub words: String,
}

#[derive(Debug, Default, Serialize, Deserialize)]
#[serde(default)]
struct Kept {
    /// How many there have been. A number is never used twice, as your agent may have been told it.
    count: u32,
    runs: Vec<Run>,
}

fn read(folder: &Path) -> Kept {
    let text = fs::read_to_string(folder.join(RUNS)).unwrap_or_default();
    serde_json::from_str(&text).unwrap_or_default()
}

fn write(folder: &Path, kept: &Kept) -> Result<()> {
    write_whole(&folder.join(RUNS), &serde_json::to_vec_pretty(kept)?)
}

/// The commands of a step that can be run, in order.
pub fn commands(step: &Step) -> impl Iterator<Item = &String> {
    step.parts.iter().filter(|part| part.what == What::Run).flat_map(|part| &part.commands)
}

/// What became of this command of the step, if you ran it for this build.
pub fn run_of<'a>(runs: &'a [Run], step: &Step, command: &str) -> Option<&'a Run> {
    let of_step = |run: &&Run| step.is(&run.step) || step.whole.contains(&run.step);
    let of_this_build = |run: &&Run| step.again.is_empty() || run.again == step.again;
    // The step can have had another key when you ran it before.
    runs.iter().rev().filter(|run| run.command == command).filter(of_step).find(of_this_build)
}

impl Store {
    pub(crate) fn printed_folder(&self, project: &str, name: &str) -> Result<PathBuf> {
        Ok(self.plan_file(project, name)?.with_extension(PRINTED))
    }

    pub fn printed_file(&self, project: &str, name: &str, number: u32) -> Result<PathBuf> {
        Ok(self.printed_folder(project, name)?.join(format!("{number}.txt")))
    }

    /// Every command you ran from this plan, as it went the last time.
    pub fn runs(&self, project: &str, name: &str) -> Vec<Run> {
        self.printed_folder(project, name).map(|folder| read(&folder).runs).unwrap_or_default()
    }

    /// The same file for the cloud copy, with the words. None if you ran nothing.
    pub fn runs_for_the_cloud(&self, project: &str, name: &str) -> Option<String> {
        let mut runs = self.runs(project, name);
        for run in &mut runs {
            run.words = away(run, &self.printed_file(project, name, run.number).ok()?);
            (run.errors, run.excerpt) = (Vec::new(), Vec::new());
        }
        if runs.is_empty() { None } else { serde_json::to_string(&Kept { count: 0, runs }).ok() }
    }

    /// Keeps a run that starts now, in the place of the last one of the same command, and makes the file for what it
    /// prints.
    pub fn start_run(&self, project: &str, name: &str, run: Run) -> Result<(Run, File)> {
        let folder = self.printed_folder(project, name)?;
        fs::create_dir_all(&folder)?;
        let mut kept = read(&folder);
        kept.count = kept.runs.iter().map(|run| run.number).max().unwrap_or_default().max(kept.count) + 1;
        let run = Run { number: kept.count, state: State::Running, ..run };
        let file = File::create(folder.join(format!("{}.txt", run.number)))?;
        let same = |old: &Run| old.step == run.step && old.command == run.command;
        for old in kept.runs.extract_if(.., |old| same(old)) {
            let _ = fs::remove_file(folder.join(format!("{}.txt", old.number)));
        }
        kept.runs.push(run.clone());
        write(&folder, &kept)?;
        Ok((run, file))
    }

    /// Says how it ended.
    pub fn end_run(&self, project: &str, name: &str, ended: &Run) -> Result<()> {
        let folder = self.printed_folder(project, name)?;
        let mut kept = read(&folder);
        let run = kept.runs.iter_mut().find(|run| run.number == ended.number);
        *run.ok_or_else(|| Error::said("That command isn't there any more."))? = ended.clone();
        write(&folder, &kept)
    }

    /// Every command that ran in this project, for any plan.
    pub fn known_commands(&self, project: &str) -> BTreeSet<String> {
        let all = self.all_printed().into_iter().filter(|(of, _)| of == project);
        all.flat_map(|(_, folder)| read(&folder).runs).map(|run| run.command).collect()
    }

    /// Dogear was closed or stopped in the middle of these.
    pub fn nothing_runs(&self) {
        for (_, folder) in self.all_printed() {
            let mut kept = read(&folder);
            let running = kept.runs.iter_mut().filter(|run| run.state == State::Running);
            if running.map(|run| run.state = State::Stopped).count() > 0 {
                let _ = write(&folder, &kept);
            }
        }
    }

    /// Each with its project.
    fn all_printed(&self) -> Vec<(String, PathBuf)> {
        let printed = |folder: &PathBuf| folder.extension().is_some_and(|it| it == PRINTED) && folder.is_dir();
        folders(self.root())
            .into_iter()
            .flat_map(|(project, _)| {
                let inside = fs::read_dir(self.plans_folder(&project)).into_iter().flatten().flatten();
                inside.map(|entry| entry.path()).filter(printed).map(move |folder| (project.clone(), folder))
            })
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use std::io::Write;

    use chrono::Local;

    use super::*;

    const PLAN: &str = "- Build\n  Run: git pull\n  Run: npm run build\n- Look";

    fn with_a_plan() -> (tempfile::TempDir, Store, String) {
        let folder = tempfile::tempdir().unwrap();
        let store = Store::new(folder.path().to_path_buf());
        let name = store.add_plan("Town", PLAN, Local::now()).unwrap().name;
        (folder, store, name)
    }

    fn of(command: &str) -> Run {
        Run { step: "build".into(), command: command.into(), ..Run::default() }
    }

    #[test]
    fn the_last_run_of_each_command_is_kept() {
        let (_folder, store, name) = with_a_plan();
        let (pull, mut file) = store.start_run("Town", &name, of("git pull")).unwrap();
        file.write_all(b"Already up to date.\n").unwrap();
        drop(file);
        store.end_run("Town", &name, &Run { state: State::Worked, code: Some(0), ..pull }).unwrap();
        let (first, _) = store.start_run("Town", &name, of("npm run build")).unwrap();
        let (again, _) = store.start_run("Town", &name, of("npm run build")).unwrap();
        assert_eq!((first.number, again.number, again.state), (2, 3, State::Running));
        assert!(!store.printed_file("Town", &name, 2).unwrap().exists());
        assert!(store.printed_file("Town", &name, 3).unwrap().exists());
        assert!(store.end_run("Town", &name, &first).is_err());

        let runs = store.runs("Town", &name);
        let plan = store.plan("Town", &name).unwrap();
        let step = plan.plan.steps().next().unwrap();
        assert_eq!(commands(step).collect::<Vec<_>>(), ["git pull", "npm run build"]);
        assert_eq!(run_of(&runs, step, "git pull").unwrap().state, State::Worked);
        assert_eq!(run_of(&runs, step, "git push"), None);
        // It's to be tested again, so it has to be run again.
        assert_eq!(run_of(&runs, &Step { again: "0.5".into(), ..step.clone() }, "git pull"), None);
        assert_eq!(store.known_commands("Town").len(), 2);
        assert!(store.known_commands("Paint").is_empty());
    }

    #[test]
    fn a_command_that_dogear_was_closed_on_isnt_running() {
        let (_folder, store, name) = with_a_plan();
        store.start_run("Town", &name, of("git pull")).unwrap();
        store.nothing_runs();
        assert_eq!(store.runs("Town", &name)[0].state, State::Stopped);
    }

    #[test]
    fn the_plans_folder_still_has_one_plan() {
        let (_folder, store, name) = with_a_plan();
        store.start_run("Town", &name, of("git pull")).unwrap();
        assert_eq!(store.plans().len(), 1);
        assert!(store.runs("Town", "..").is_empty() && store.start_run("Town", "..", of("a")).is_err());
    }
}
