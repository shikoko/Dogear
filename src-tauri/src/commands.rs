//! What the notebook window asks for: the settings, and what's going on now.

use std::path::PathBuf;

use serde::Serialize;
use tauri::{AppHandle, State};

use crate::capture::lock;
use crate::error::Result;
use crate::running::Running;
use crate::settings::{LONGEST, SHORTEST, Settings};
use crate::shortcut::{self, Which};
use crate::state::{Dogear, Recording};
use crate::target::{self, Target};
use crate::updates::{self, Update};
use crate::{preview, tray};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Overview {
    settings: Settings,
    /// Where the notes are.
    folder: PathBuf,
    recording: Option<Target>,
    /// An app on the list that's still opening.
    waiting_for: Option<Target>,
    recording_problem: String,
    settings_problem: String,
    shortcut_problem: String,
    /// The shortest and the longest a clip can be, in seconds.
    seconds_range: (u64, u64),
    update: Update,
    /// The versions of the apps that are running, for the ones that say it.
    running: Vec<Running>,
}

#[tauri::command]
pub fn overview(app: AppHandle, dogear: State<'_, Dogear>) -> Overview {
    let recording = dogear.recording();
    Overview {
        settings: dogear.settings(),
        folder: dogear.store.root().to_path_buf(),
        recording: recording.window,
        waiting_for: recording.waiting,
        recording_problem: recording.problem,
        settings_problem: dogear.settings_problem.clone(),
        shortcut_problem: lock(&dogear.shortcut_problem).clone(),
        seconds_range: (SHORTEST, LONGEST),
        update: updates::now(&app),
        running: lock(&dogear.running).clone(),
    }
}

#[tauri::command(async)]
pub fn open_apps() -> Vec<Target> {
    target::open_apps()
}

#[tauri::command(async)]
pub fn app_picture(dogear: State<'_, Dogear>, exe: String) -> Option<String> {
    preview::of_app(&dogear, &exe)
}

#[tauri::command(async)]
pub fn add_app(app: AppHandle, dogear: State<'_, Dogear>, exe: String, project: String) -> Result<()> {
    dogear.change_settings(&app, |settings| settings.add(&exe, &project))
}

#[tauri::command(async)]
pub fn remove_app(app: AppHandle, dogear: State<'_, Dogear>, exe: String) -> Result<()> {
    dogear.change_settings(&app, |settings| {
        settings.remove(&exe);
        Ok(())
    })?;
    // Forgotten now, not once you've left the notebook.
    if dogear.recording().window.is_some_and(|window| window.exe.eq_ignore_ascii_case(&exe)) {
        dogear.recorder.stop();
        dogear.set_recording(&app, Recording::default());
    }
    Ok(())
}

/// Names a project. It keeps its folder, and an empty name gives it the folder's name again.
#[tauri::command(async)]
pub fn name_project(app: AppHandle, dogear: State<'_, Dogear>, project: String, name: String) -> Result<()> {
    dogear.change_settings(&app, |settings| settings.call(&project, &name, dogear.store.root()))
}

#[tauri::command(async)]
pub fn set_seconds(app: AppHandle, dogear: State<'_, Dogear>, seconds: u64) -> Result<()> {
    dogear.change_settings(&app, |settings| {
        settings.seconds = seconds.clamp(SHORTEST, LONGEST);
        Ok(())
    })?;
    // The next recording has the new length.
    dogear.recorder.stop();
    dogear.set_recording(&app, Recording::default());
    Ok(())
}

#[tauri::command(async)]
pub fn set_paused(app: AppHandle, paused: bool) -> Result<()> {
    tray::set_paused(&app, paused)
}

#[tauri::command(async)]
pub fn set_shortcut(app: AppHandle, shortcut: String) -> Result<()> {
    shortcut::change(&app, &shortcut, Which::Note)
}

/// Empty for only one shortcut.
#[tauri::command(async)]
pub fn set_video_shortcut(app: AppHandle, shortcut: String) -> Result<()> {
    shortcut::change(&app, &shortcut, Which::Video)
}

/// Empty for none.
#[tauri::command(async)]
pub fn set_plan_shortcut(app: AppHandle, shortcut: String) -> Result<()> {
    shortcut::change(&app, &shortcut, Which::Plan)
}
