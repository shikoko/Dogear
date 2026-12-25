//! What the running app holds on to.

use std::path::PathBuf;
use std::sync::Mutex;
use std::sync::atomic::AtomicBool;

use tauri::{AppHandle, Emitter};

use crate::capture::Recorder;
use crate::cloud::Cloud;
use crate::error::Result;
use crate::note_box::Wanted;
use crate::pending::Pending;
use crate::place::Place;
use crate::run_now::Now;
use crate::running::Running;
use crate::saving::Saving;
use crate::settings::{self, Settings};
use crate::speech::Speech;
use crate::speech_page::Getting;
use crate::store::Store;
use crate::strip::Strip;
use crate::target::Target;
use crate::turns::lock;
use crate::updates::Updates;

/// Sent to the windows when the settings, or what's being recorded, changed.
pub const CHANGED: &str = "changed";

/// What's being recorded now, or why the window in front isn't.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Recording {
    pub window: Option<Target>,
    /// An app on the list that's still opening.
    pub waiting: Option<Target>,
    pub problem: String,
}

pub struct Dogear {
    pub store: Store,
    pub recorder: Recorder,
    /// The note being written, while the note box is open.
    pub pending: Mutex<Option<Pending>>,
    /// The shortcut was pressed, and the note box isn't open yet.
    pub pressing: AtomicBool,
    /// What was asked for by pressing one again before the note box opened.
    pub pressed_again: Mutex<Option<Wanted>>,
    /// The notes whose picture and clip are being saved, so that Quit can wait for them.
    pub saving: Saving,
    /// Why the settings are the defaults, if they couldn't be read.
    pub settings_problem: String,
    /// Why a shortcut doesn't work, if one doesn't.
    pub shortcut_problem: Mutex<String>,
    /// Held while shortcuts are turned on or off: two at once would say that the keys are taken.
    pub settling: Mutex<()>,
    /// Where the notebook opened, or was when that was last kept.
    pub placed: Mutex<Option<Place>>,
    /// The new version of Dogear, if there is one.
    pub updates: Updates,
    /// The command of a test plan that's running, if there is one.
    pub command: Now,
    /// How the last one ended, while the line that says it is over your app.
    pub strip: Strip,
    /// The apps that are running and tell Dogear about themselves.
    pub running: Mutex<Vec<Running>>,
    /// The copy of the notes in your Cloudflare account, if you have one.
    pub cloud: Cloud,
    /// The program that writes down what you say.
    pub speech: Speech,
    /// The download that it needs.
    pub getting: Getting,
    recording: Mutex<Recording>,
    settings: Mutex<Settings>,
}

impl Dogear {
    pub fn open(root: PathBuf) -> Self {
        let (settings, problem) = settings::load(&root);
        Self {
            cloud: Cloud::open(&root),
            store: Store::new(root),
            recorder: Recorder::default(),
            pending: Mutex::new(None),
            pressing: AtomicBool::new(false),
            pressed_again: Mutex::new(None),
            saving: Saving::default(),
            settings_problem: problem.unwrap_or_default(),
            shortcut_problem: Mutex::new(String::new()),
            settling: Mutex::new(()),
            placed: Mutex::new(None),
            updates: Updates::default(),
            command: Now::default(),
            strip: Strip::default(),
            running: Mutex::new(Vec::new()),
            speech: Speech::default(),
            getting: Getting::default(),
            recording: Mutex::new(Recording::default()),
            settings: Mutex::new(settings),
        }
    }

    pub fn recording(&self) -> Recording {
        lock(&self.recording).clone()
    }

    /// Remembers what's being recorded, and tells the windows if that's news.
    pub fn set_recording(&self, app: &AppHandle, new: Recording) {
        let mut recording = lock(&self.recording);
        if *recording != new {
            *recording = new;
            drop(recording);
            let _ = app.emit(CHANGED, ());
        }
    }

    pub fn settings(&self) -> Settings {
        lock(&self.settings).clone()
    }

    /// Changes the settings and saves them. If they can't be saved, nothing changes.
    pub fn change_settings(&self, app: &AppHandle, change: impl FnOnce(&mut Settings) -> Result<()>) -> Result<()> {
        let mut settings = lock(&self.settings);
        let mut changed = settings.clone();
        change(&mut changed)?;
        settings::save(self.store.root(), &changed)?;
        *settings = changed;
        drop(settings);
        app.emit(CHANGED, ())?;
        Ok(())
    }
}
