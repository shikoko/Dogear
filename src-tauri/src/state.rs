//! What the running app holds on to.

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Mutex;
use std::sync::atomic::AtomicBool;
use std::time::Instant;

use tauri::{AppHandle, Emitter};

use crate::capture::{Recorder, lock};
use crate::error::Result;
use crate::pending::Pending;
use crate::settings::{self, Settings};
use crate::store::Store;
use crate::target::Target;
use crate::updates::Updates;

/// Sent to the windows when the settings, or what's being recorded, changed.
pub const CHANGED: &str = "changed";

/// What's being recorded now, or why the window in front couldn't be.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Recording {
    pub window: Option<Target>,
    pub problem: String,
}

pub struct Dogear {
    pub store: Store,
    pub recorder: Recorder,
    /// The note being written, while the note box is open.
    pub pending: Mutex<Option<Pending>>,
    /// The shortcut was pressed, and the note box isn't open yet.
    pub pressing: AtomicBool,
    /// It was pressed again before the note box opened.
    pub pressed_again: AtomicBool,
    /// Held while a note's picture and clip are saved, so that Quit can wait for them.
    pub saving: Mutex<()>,
    /// The last time each note was marked fixed, by its project and id.
    pub fixed: Mutex<HashMap<(String, String), Instant>>,
    /// Why the settings are the defaults, if they couldn't be read.
    pub settings_problem: String,
    /// Why the shortcut doesn't work, if it doesn't.
    pub shortcut_problem: Mutex<String>,
    /// The new version of Dogear, if there is one.
    pub updates: Updates,
    recording: Mutex<Recording>,
    settings: Mutex<Settings>,
}

impl Dogear {
    pub fn open(root: PathBuf) -> Self {
        let (settings, problem) = settings::load(&root);
        Self {
            store: Store::new(root),
            recorder: Recorder::default(),
            pending: Mutex::new(None),
            pressing: AtomicBool::new(false),
            pressed_again: AtomicBool::new(false),
            saving: Mutex::new(()),
            fixed: Mutex::new(HashMap::new()),
            settings_problem: problem.unwrap_or_default(),
            shortcut_problem: Mutex::new(String::new()),
            updates: Updates::default(),
            recording: Mutex::new(Recording::default()),
            settings: Mutex::new(settings),
        }
    }

    pub fn recording(&self) -> Recording {
        lock(&self.recording).clone()
    }

    /// Remembers what's being recorded, and tells the windows if that's news.
    pub fn set_recording(&self, app: &AppHandle, window: Option<Target>, problem: String) {
        let new = Recording { window, problem };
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
