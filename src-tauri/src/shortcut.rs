//! The shortcut that starts a note, from any app.

use tauri::{AppHandle, Manager};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

use crate::capture::lock;
use crate::error::{Error, Result};
use crate::note_box;
use crate::state::Dogear;

/// Turns on the shortcut from the settings. If it can't be, the notebook says why.
pub fn start(app: &AppHandle) {
    let dogear = app.state::<Dogear>();
    if let Err(problem) = register(app, &dogear.settings().shortcut) {
        *lock(&dogear.shortcut_problem) = problem.to_string();
    }
}

/// Changes the shortcut. If the new one can't be used, the old one carries on.
pub fn change(app: &AppHandle, new: &str) -> Result<()> {
    let dogear = app.state::<Dogear>();
    let old = dogear.settings().shortcut;
    let shortcuts = app.global_shortcut();
    if parse(new)? != parse(&old)? || !shortcuts.is_registered(old.as_str()) {
        register(app, new)?;
    }
    let saved = dogear.change_settings(app, |settings| {
        settings.shortcut = new.to_string();
        lock(&dogear.shortcut_problem).clear();
        Ok(())
    });
    let unused = if saved.is_ok() { old.as_str() } else { new };
    if parse(new)? != parse(&old)? && shortcuts.is_registered(unused) {
        let _ = shortcuts.unregister(unused);
    }
    saved
}

fn parse(keys: &str) -> Result<Shortcut> {
    keys.parse().map_err(|_| Error::said(format!("{keys} can't be used as a shortcut. Choose another one.")))
}

fn register(app: &AppHandle, keys: &str) -> Result<()> {
    let pressed = |app: &AppHandle, _: &Shortcut, event: tauri_plugin_global_shortcut::ShortcutEvent| {
        if event.state == ShortcutState::Pressed {
            note_box::press(app);
        }
    };
    app.global_shortcut()
        .on_shortcut(parse(keys)?, pressed)
        .map_err(|_| Error::said(format!("Another app already uses {keys}. Choose another shortcut.")))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::settings::Settings;

    #[test]
    fn shortcuts_are_read_as_they_are_shown() {
        assert!(parse(&Settings::default().shortcut).is_ok());
        for keys in ["Ctrl+Shift+A", "Alt+Q", "Alt+1", "F8", "Ctrl+Alt+Super+PageDown"] {
            assert!(parse(keys).is_ok(), "{keys}");
        }
        for keys in ["", "Ctrl", "Ctrl+Nonsense"] {
            assert!(parse(keys).is_err(), "{keys}");
        }
    }
}
