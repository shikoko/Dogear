//! What the windows can do with a test plan's commands. Only pressing a command's button gets to `run_command`: an AI has
//! no way to it (mcp.rs).

use std::path::Path;

use serde::Serialize;
use tauri::{AppHandle, State, WebviewWindow};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;

use crate::error::{Error, Result};
use crate::printed::lines_of;
use crate::run_now::{self, Asked};
use crate::run_words;
use crate::runs::{Run, commands, run_of};
use crate::state::Dogear;
use crate::strip::Told;
use crate::{code_folder, told};

/// The most lines a window gets at once.
const PAGE: usize = 2000;

/// Everything about a plan's commands.
#[derive(Serialize)]
pub struct Runs {
    /// Where they run. Empty until you choose it.
    folder: String,
    /// Why they can't run there, if they can't.
    problem: String,
    /// The git branch that's there now.
    branch: String,
    /// What a running app says the folder is, until you choose one.
    suggested: String,
    /// How each one went the last time, by the key its step has now.
    runs: Vec<Run>,
    /// When the one that's running last printed something.
    heard: String,
    /// The command that's running, from any plan.
    running: String,
    /// The plan's commands that ran before in this project.
    known: Vec<String>,
}

#[tauri::command(async)]
pub fn runs(dogear: State<'_, Dogear>, project: String, name: String) -> Result<Runs> {
    let plan = dogear.store.plan(&project, &name)?;
    let settings = dogear.settings();
    let folder = settings.folders.get(&project).cloned().unwrap_or_default();
    let problem = code_folder::check(&folder).err().filter(|_| !folder.is_empty());
    let (all, heard) = dogear.command.with(&project, &name, |live| {
        let mut all = dogear.store.runs(&project, &name);
        let Some(live) = live else { return (all, String::new()) };
        if let Some(run) = all.iter_mut().find(|run| run.number == live.number) {
            (run.lines, run.excerpt) = (live.lines, live.last);
        }
        (all, live.heard)
    });
    let of_plan: Vec<_> =
        plan.plan.steps().flat_map(|step| commands(step).map(move |command| (step, command))).collect();
    let now = of_plan.iter().filter_map(|(step, command)| {
        let run = run_of(&all, step, command)?;
        Some(Run { step: step.key.clone(), ..run.clone() })
    });
    let known = dogear.store.known_commands(&project);
    Ok(Runs {
        problem: problem.map(|problem| problem.to_string()).unwrap_or_default(),
        branch: told::branch(Path::new(&folder)).unwrap_or_default(),
        suggested: if folder.is_empty() { code_folder::suggested(&settings, &project) } else { String::new() },
        folder,
        runs: now.collect(),
        heard,
        running: dogear.command.command(),
        known: of_plan.iter().map(|(_, command)| (*command).clone()).filter(|it| known.contains(it)).collect(),
    })
}

/// You pressed Run. `command` is what was on the screen.
#[tauri::command(async)]
pub fn run_command(app: AppHandle, project: String, name: String, key: String, command: String) -> Result<()> {
    run_now::start(&app, Asked { project, name, key, command })
}

#[tauri::command(async)]
pub fn stop_command(dogear: State<'_, Dogear>) {
    dogear.command.stop();
}

/// Lines of what a command printed, from this one on.
#[tauri::command(async)]
pub fn printed(
    dogear: State<'_, Dogear>,
    project: String,
    name: String,
    number: u32,
    from: usize,
) -> Result<Vec<String>> {
    lines_of(&dogear.store.printed_file(&project, &name, number)?, from, PAGE)
}

/// In the program you read text files with.
#[tauri::command(async)]
pub fn open_printed(
    app: AppHandle,
    dogear: State<'_, Dogear>,
    project: String,
    name: String,
    number: u32,
) -> Result<()> {
    let file = dogear.store.printed_file(&project, &name, number)?;
    let opened = app.opener().open_path(file.to_string_lossy(), None::<&str>);
    opened.map_err(|problem| Error::said(format!("The file couldn't be opened: {problem}")))
}

/// How it went, as your coding agent is told it, to paste somewhere.
#[tauri::command(async)]
pub fn run_in_words(dogear: State<'_, Dogear>, project: String, name: String, number: u32) -> Result<String> {
    let runs = dogear.store.runs(&project, &name);
    let run = runs.iter().find(|run| run.number == number);
    let run = run.ok_or_else(|| Error::said("That command isn't there any more."))?;
    Ok(run_words::in_words(run, &dogear.store.printed_file(&project, &name, number)?))
}

/// The project's code is here. Its commands run in this folder from now on.
#[tauri::command(async)]
pub fn use_folder(app: AppHandle, dogear: State<'_, Dogear>, project: String, folder: String) -> Result<()> {
    keep_folder(&app, &dogear, &project, &folder)
}

/// Asks you for the folder, with Windows' own window.
#[tauri::command(async)]
pub fn choose_folder(app: AppHandle, window: WebviewWindow, dogear: State<'_, Dogear>, project: String) -> Result<()> {
    let settings = dogear.settings();
    let now = settings.folders.get(&project).cloned().unwrap_or_else(|| code_folder::suggested(&settings, &project));
    let mut asking = app.dialog().file().set_parent(&window).set_title("Where is the code?");
    if !now.is_empty() {
        asking = asking.set_directory(now);
    }
    match asking.blocking_pick_folder().and_then(|folder| folder.into_path().ok()) {
        Some(folder) => keep_folder(&app, &dogear, &project, &folder.to_string_lossy()),
        None => Ok(()),
    }
}

fn keep_folder(app: &AppHandle, dogear: &Dogear, project: &str, folder: &str) -> Result<()> {
    code_folder::check(folder)?;
    dogear.change_settings(app, |settings| {
        settings.folders.insert(project.to_string(), folder.to_string());
        Ok(())
    })
}

/// What the line over the app says.
#[tauri::command(async)]
pub fn told_run(dogear: State<'_, Dogear>) -> Option<Told> {
    dogear.strip.now()
}
