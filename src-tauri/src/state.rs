//! What the running app holds on to.

use std::path::PathBuf;
use std::sync::Mutex;

use tauri::{AppHandle, Emitter};

use crate::capture::lock;
use crate::error::Result;
use crate::settings::{self, Settings};

/// Sent to the windows when the settings, or what's being recorded, changed.
pub const CHANGED: &str = "changed";

pub struct Dogear {
    root: PathBuf,
    settings: Mutex<Settings>,
}

impl Dogear {
    pub fn open(root: PathBuf) -> Self {
        let (settings, _) = settings::load(&root);
        Self { root, settings: Mutex::new(settings) }
    }

    pub fn settings(&self) -> Settings {
        lock(&self.settings).clone()
    }

    /// Changes the settings and saves them. If they can't be saved, nothing changes.
    pub fn change_settings(&self, app: &AppHandle, change: impl FnOnce(&mut Settings) -> Result<()>) -> Result<()> {
        let mut settings = lock(&self.settings);
        let mut changed = settings.clone();
        change(&mut changed)?;
        settings::save(&self.root, &changed)?;
        *settings = changed;
        drop(settings);
        app.emit(CHANGED, ())?;
        Ok(())
    }
}
