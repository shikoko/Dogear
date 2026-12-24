//! Elsewhere there's nothing to install: enough to work on the window.

use std::path::{Path, PathBuf};

use super::Installed;

const ONLY_WINDOWS: &str = "Dogear's setup only installs on Windows.";

pub fn can_show_window() -> bool {
    true
}

pub fn default_folder(everyone: bool) -> String {
    std::env::temp_dir().join(if everyone { "everyone" } else { "you" }).join("Dogear").display().to_string()
}

pub fn installs() -> Vec<Installed> {
    Vec::new()
}

pub fn running() -> bool {
    false
}

pub fn run_installer(_everyone: bool, _args: &[String], _elevate: bool) -> Result<(), String> {
    Err(ONLY_WINDOWS.into())
}

pub fn open(_folder: &str) -> Result<(), String> {
    Err(ONLY_WINDOWS.into())
}

pub fn desktop_shortcut(_folder: &str) -> Result<(), String> {
    Err(ONLY_WINDOWS.into())
}

pub fn run_installer_with_its_pages() {}

pub fn is_uninstaller() -> bool {
    false
}

pub fn run_from_temporary_copy() {}

pub fn run_uninstaller_as_asked(_args: &[String]) -> i32 {
    2
}

pub fn uninstall(_folder: &str, _everyone: bool) -> Result<(), String> {
    Err(ONLY_WINDOWS.into())
}

pub fn notes_folder() -> Option<PathBuf> {
    None
}

pub fn show_folder(_folder: &Path) -> Result<(), String> {
    Err(ONLY_WINDOWS.into())
}

pub fn remove_window_data() {}

pub fn delete_self_later() {}
