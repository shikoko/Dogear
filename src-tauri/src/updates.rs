//! New versions of Dogear, from the project's GitHub releases.
//!
//! The Build workflow puts a `latest.json` on each release, which lists the signed setups.
//! It's a public file, so there's no account, and nothing about you or your notes is sent.
//! An update only installs if it's signed with the key whose public half is in
//! `tauri.conf.json`. The way it works is Tributary's and Mathom's.
//!
//! An update downloads as soon as it's found, and installs when you restart for it, or when
//! you quit Dogear.
//!
//! If you get betas, a file on the repository's `updates` branch is read instead. It always
//! offers the newest version, beta or not (`.github/scripts/beta-channel.sh`). Turning betas
//! off never goes back to an older version.

use std::sync::Mutex;
use std::time::Duration;

use chrono::{DateTime, Local};
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_updater::UpdaterExt;

use crate::error::{Error, Result};
use crate::place;
use crate::state::{CHANGED, Dogear};
use crate::turns::lock;

const BETAS: &str = "https://raw.githubusercontent.com/shikoko/dogear/updates/beta/latest.json";
/// The same as in `tauri.conf.json`.
const RELEASES: &str = "https://github.com/shikoko/dogear/releases/latest/download/latest.json";

/// The first look is a little after starting.
const FIRST: Duration = Duration::from_secs(10);
const EVERY: Duration = Duration::from_secs(6 * 60 * 60);
/// How long each place has to answer, and then how long the download can take.
const ANSWER: Duration = Duration::from_secs(30);
const DOWNLOAD: Duration = Duration::from_secs(15 * 60);

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Stage {
    #[default]
    Idle,
    Checking,
    Downloading,
    /// Downloaded, and its signature is right.
    Ready,
    Installing,
}

/// What the settings show about updates.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Update {
    /// The version that's running.
    version: String,
    /// False for a copy built from the source: an update would replace it with a release.
    supported: bool,
    betas: bool,
    stage: Stage,
    /// The new version, or empty.
    found: String,
    checked: Option<DateTime<Local>>,
    problem: String,
}

/// What's known about a new version, and its setup once that's downloaded.
#[derive(Default)]
pub struct Updates(Mutex<Known>);

#[derive(Default)]
struct Known {
    stage: Stage,
    update: Option<tauri_plugin_updater::Update>,
    setup: Option<Vec<u8>>,
    checked: Option<DateTime<Local>>,
    problem: String,
}

fn supported() -> bool {
    !cfg!(debug_assertions)
}

/// Whether to look for betas: as chosen, or else as the version that's running is.
fn wants_betas(chosen: Option<bool>, version: &str) -> bool {
    chosen.unwrap_or_else(|| version.contains("-beta."))
}

/// Where to look, in order: the first that answers counts. There's no file for betas before
/// the first one.
fn places(betas: bool) -> Vec<tauri::Url> {
    let places: &[&str] = if betas { &[BETAS, RELEASES] } else { &[RELEASES] };
    places.iter().filter_map(|place| tauri::Url::parse(place).ok()).collect()
}

pub fn now(app: &AppHandle) -> Update {
    let dogear = app.state::<Dogear>();
    let version = app.package_info().version.to_string();
    let known = lock(&dogear.updates.0);
    Update {
        betas: wants_betas(dogear.settings().betas, &version),
        version,
        supported: supported(),
        stage: known.stage,
        found: known.update.as_ref().map(|update| update.version.clone()).unwrap_or_default(),
        checked: known.checked,
        problem: known.problem.clone(),
    }
}

/// Looks for a new version by itself, a little after starting and every six hours.
pub fn start(app: AppHandle) {
    apart(move || {
        std::thread::sleep(FIRST);
        loop {
            if supported() && app.state::<Dogear>().settings().auto_update {
                look(&app);
            }
            std::thread::sleep(EVERY);
        }
    });
}

/// Runs this on a thread of its own. It has to be one that may wait for the network: the threads that
/// commands run on may not, and waiting there panics.
fn apart(work: impl FnOnce() + Send + 'static) -> std::thread::JoinHandle<()> {
    std::thread::spawn(work)
}

/// Changes what's known, and tells the windows.
fn learn(app: &AppHandle, learned: impl FnOnce(&mut Known)) {
    learned(&mut lock(&app.state::<Dogear>().updates.0));
    let _ = app.emit(CHANGED, ());
}

/// However looking for a new version ends, you're told, and can look again.
struct Ending<'a>(&'a AppHandle);

impl Drop for Ending<'_> {
    fn drop(&mut self) {
        learn(self.0, Known::ended);
    }
}

/// Looks for a new version and downloads it. This waits for the network, so run it `apart`.
fn look(app: &AppHandle) {
    let begun = {
        let dogear = app.state::<Dogear>();
        lock(&dogear.updates.0).begin()
    };
    if !begun {
        return;
    }
    let _ending = Ending(app);
    let _ = app.emit(CHANGED, ());
    match tauri::async_runtime::block_on(newest(app)) {
        Ok(update) => {
            learn(app, |known| known.found(update));
            download(app);
        }
        Err(problem) => learn(app, |known| known.failed(format!("Dogear couldn't look for updates: {problem}"))),
    }
}

async fn newest(app: &AppHandle) -> tauri_plugin_updater::Result<Option<tauri_plugin_updater::Update>> {
    let betas = now(app).betas;
    let mut builder = app.updater_builder().timeout(ANSWER).endpoints(places(betas))?;
    // The setup updates the copy in this folder: yours, or the one for everyone on the PC.
    if let Some(folder) = std::env::current_exe().ok().and_then(|exe| exe.parent().map(|it| it.display().to_string())) {
        builder = builder.installer_arg(format!("\"/INSTALLED={folder}\""));
    }
    match builder.build()?.check().await {
        // There's no release yet.
        Err(tauri_plugin_updater::Error::ReleaseNotFound) => Ok(None),
        answer => answer,
    }
}

fn download(app: &AppHandle) {
    let wanted = {
        let dogear = app.state::<Dogear>();
        let known = lock(&dogear.updates.0);
        known.update.clone().filter(|_| known.stage == Stage::Downloading)
    };
    let Some(mut update) = wanted else { return };
    update.timeout = Some(DOWNLOAD);
    // Its signature is checked here too.
    match tauri::async_runtime::block_on(update.download(|_, _| {}, || {})) {
        Ok(setup) => learn(app, |known| {
            known.setup = Some(setup);
            known.stage = Stage::Ready;
        }),
        Err(problem) => learn(app, |known| known.failed(format!("The new version couldn't be downloaded: {problem}"))),
    }
}

impl Known {
    /// False if it's busy already.
    fn begin(&mut self) -> bool {
        let free = matches!(self.stage, Stage::Idle | Stage::Ready);
        if free {
            self.stage = Stage::Checking;
            self.problem.clear();
        }
        free
    }

    /// What the newest version is, or that this is it.
    fn found(&mut self, update: Option<tauri_plugin_updater::Update>) {
        let version = |update: &Option<tauri_plugin_updater::Update>| update.as_ref().map(|it| it.version.clone());
        if version(&self.update) != version(&update) {
            self.setup = None;
        }
        self.checked = Some(Local::now());
        self.stage = match (&update, &self.setup) {
            (None, _) => Stage::Idle,
            (_, Some(_)) => Stage::Ready,
            _ => Stage::Downloading,
        };
        self.update = update;
    }

    /// A setup that's downloaded already can still be installed.
    fn failed(&mut self, problem: String) {
        self.problem = problem;
        self.stage = if self.setup.is_some() { Stage::Ready } else { Stage::Idle };
    }

    /// Nobody is looking any more. If it didn't say how it went, something broke.
    fn ended(&mut self) {
        if matches!(self.stage, Stage::Checking | Stage::Downloading) {
            self.failed("Dogear couldn't look for updates. Something went wrong. Try again.".into());
        }
    }

    /// What to install, once.
    fn take(&mut self) -> Option<(tauri_plugin_updater::Update, Vec<u8>)> {
        if self.stage != Stage::Ready {
            return None;
        }
        let ready = self.update.clone().zip(self.setup.clone())?;
        self.stage = Stage::Installing;
        Some(ready)
    }
}

/// Installs a new version that's waiting, as Dogear quits. The setup shows no window and
/// doesn't open Dogear again.
pub fn install_on_quit(app: &AppHandle) {
    let ready = lock(&app.state::<Dogear>().updates.0).take();
    if let Some((update, setup)) = ready {
        let _ = update.restart_after_install(false).install(setup);
    }
}

#[tauri::command(async)]
pub fn check_for_update(app: AppHandle) {
    if supported() {
        apart(move || look(&app));
    }
}

/// Installs the new version and opens it. It only comes back if that didn't work.
#[tauri::command(async)]
pub fn restart_to_update(app: AppHandle) -> Result<()> {
    let dogear = app.state::<Dogear>();
    if lock(&dogear.pending).is_some() {
        return Err(Error::said("You're writing a note. Save it or throw it away first."));
    }
    let command = dogear.command.command();
    if !command.is_empty() {
        return Err(Error::said(format!("`{command}` is still running. Stop it, or wait until it ends.")));
    }
    // A note that's being saved gets its picture and clip.
    let _saved = dogear.saving.all_saved();
    let ready = lock(&dogear.updates.0).take();
    let Some((update, setup)) = ready else {
        return Err(Error::said("The new version isn't downloaded yet."));
    };
    let _ = app.emit(CHANGED, ());
    // The setup's window and the new version open on the same screen.
    place::keep(&app);
    // Its file is replaced too.
    dogear.speech.stop();
    if let Err(problem) = update.install(setup) {
        lock(&dogear.updates.0).failed(String::new());
        return Err(Error::said(format!("The new version couldn't be installed: {problem}")));
    }
    app.restart()
}

#[tauri::command(async)]
pub fn set_auto_update(app: AppHandle, dogear: State<'_, Dogear>, on: bool) -> Result<()> {
    dogear.change_settings(&app, |settings| {
        settings.auto_update = on;
        Ok(())
    })
}

/// Looks again straight away, as the newest version may be another one now.
#[tauri::command(async)]
pub fn set_betas(app: AppHandle, dogear: State<'_, Dogear>, on: bool) -> Result<()> {
    dogear.change_settings(&app, |settings| {
        settings.betas = Some(on);
        Ok(())
    })?;
    check_for_update(app.clone());
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_beta_gets_betas_until_you_choose() {
        assert!(wants_betas(None, "0.2.0-beta.4"));
        assert!(!wants_betas(None, "0.2.0"));
        assert!(!wants_betas(Some(false), "0.2.0-beta.4"));
        assert!(wants_betas(Some(true), "0.2.0"));
    }

    #[test]
    fn betas_are_looked_for_first() {
        let read = |betas| places(betas).iter().map(ToString::to_string).collect::<Vec<_>>();
        assert_eq!(read(true), [BETAS, RELEASES]);
        assert_eq!(read(false), [RELEASES]);
        assert!(include_str!("../tauri.conf.json").contains(RELEASES));
    }

    #[test]
    fn it_looks_once_at_a_time_and_says_what_went_wrong() {
        let mut known = Known::default();
        assert!(known.begin());
        assert!(!known.begin());
        known.failed("No network".into());
        assert_eq!((known.stage, known.problem.as_str()), (Stage::Idle, "No network"));
        assert!(known.begin() && known.problem.is_empty());
        known.found(None);
        assert_eq!(known.stage, Stage::Idle);
        assert!(known.checked.is_some() && known.take().is_none());
    }

    #[test]
    fn a_look_that_breaks_doesnt_go_on_forever() {
        for stage in [Stage::Checking, Stage::Downloading] {
            let mut known = Known { stage, ..Known::default() };
            known.ended();
            assert!(known.stage == Stage::Idle && known.problem.contains("Try again") && known.begin());
        }
        // One that went well stays as it is.
        let mut known = Known { stage: Stage::Ready, setup: Some(vec![1]), ..Known::default() };
        known.ended();
        assert!(known.stage == Stage::Ready && known.problem.is_empty());
    }

    #[test]
    fn a_command_can_start_a_look_that_waits() {
        fn wait() {
            tauri::async_runtime::block_on(async {});
        }
        // Commands run on this kind of thread.
        let run = |command: fn() -> bool| {
            tauri::async_runtime::block_on(tauri::async_runtime::spawn(async move { command() })).unwrap()
        };
        assert!(run(|| apart(wait).join().is_ok()));
        assert!(!run(|| std::panic::catch_unwind(wait).is_ok()), "waiting right there panics");
    }

    #[test]
    fn a_setup_that_is_downloaded_outlives_a_failed_look() {
        let mut known = Known { stage: Stage::Ready, setup: Some(vec![1]), ..Known::default() };
        assert!(known.begin());
        known.failed("No network".into());
        assert_eq!(known.stage, Stage::Ready);
        // The version it was for is no longer offered.
        assert!(known.begin());
        known.found(None);
        assert_eq!((known.stage, known.take().is_none()), (Stage::Idle, true));
    }
}
