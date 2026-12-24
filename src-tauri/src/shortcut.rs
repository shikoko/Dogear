//! The shortcut that starts a note, from any app. There can be two: one for an image and one for a video.

use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutEvent, ShortcutState};

use crate::capture::lock;
use crate::error::{Error, Result};
use crate::note_box::{self, Wanted};
use crate::settings::Settings;
use crate::state::Dogear;
use crate::windows;

/// Tells the notebook which shortcut was pressed in it: Windows keeps those keys from the window itself.
const PRESSED: &str = "shortcut";

/// Turns on the shortcuts from the settings. If one can't be, the notebook says why.
pub fn start(app: &AppHandle) {
    let settings = app.state::<Dogear>().settings();
    let shortcuts = [&settings.shortcut, &settings.video_shortcut];
    let problems = shortcuts.into_iter().filter(|keys| !keys.is_empty()).filter_map(|keys| register(app, keys).err());
    let problems: Vec<_> = problems.map(|problem| problem.to_string()).collect();
    *lock(&app.state::<Dogear>().shortcut_problem) = problems.join(" ");
}

/// Changes the shortcut, or the one for a video, which can be empty. If the new one can't be used, the old one carries on.
pub fn change(app: &AppHandle, new: &str, for_video: bool) -> Result<()> {
    let dogear = app.state::<Dogear>();
    let settings = dogear.settings();
    let (old, other) = if for_video {
        (settings.video_shortcut, settings.shortcut)
    } else {
        (settings.shortcut, settings.video_shortcut)
    };
    if !(for_video && new.is_empty()) {
        check(new, &other, for_video)?;
    }
    let shortcuts = app.global_shortcut();
    let is_on = |keys: &str| !keys.is_empty() && shortcuts.is_registered(keys);
    if !new.is_empty() && !is_on(new) {
        register(app, new)?;
    }
    let saved = dogear.change_settings(app, |settings| {
        *(if for_video { &mut settings.video_shortcut } else { &mut settings.shortcut }) = new.to_string();
        Ok(())
    });
    let (used, unused) = if saved.is_ok() { (new, old.as_str()) } else { (old.as_str(), new) };
    if is_on(unused) && !same(unused, used) && !same(unused, &other) {
        let _ = shortcuts.unregister(unused);
    }
    saved?;
    // The other one may still not work.
    let problem = if other.is_empty() || is_on(&other) { String::new() } else { taken(&other).to_string() };
    *lock(&dogear.shortcut_problem) = problem;
    Ok(())
}

fn parse(keys: &str) -> Result<Shortcut> {
    keys.parse().map_err(|_| Error::said(format!("{keys} can't be used as a shortcut. Choose another one.")))
}

fn same(one: &str, other: &str) -> bool {
    matches!((parse(one), parse(other)), (Ok(one), Ok(other)) if one == other)
}

fn taken(keys: &str) -> Error {
    Error::said(format!("Another app already uses {keys}. Choose another shortcut."))
}

/// It can be a shortcut, and isn't the other one.
fn check(new: &str, other: &str, for_video: bool) -> Result<()> {
    parse(new)?;
    if same(new, other) {
        let (other, this) = if for_video { ("an image", "a video") } else { ("a video", "an image") };
        return Err(Error::said(format!("{new} is already the shortcut for {other}. Choose another one for {this}.")));
    }
    Ok(())
}

/// What these keys ask for, as things are set now.
fn wanted(settings: &Settings, pressed: &Shortcut) -> Wanted {
    if !settings.two_shortcuts() {
        Wanted::Either
    } else if parse(&settings.video_shortcut).is_ok_and(|video| video == *pressed) {
        Wanted::Video
    } else {
        Wanted::Image
    }
}

fn register(app: &AppHandle, keys: &str) -> Result<()> {
    let pressed = |app: &AppHandle, shortcut: &Shortcut, event: ShortcutEvent| {
        if event.state != ShortcutState::Pressed {
            return;
        }
        let settings = app.state::<Dogear>().settings();
        let wanted = wanted(&settings, shortcut);
        if windows::notebook_in_front(app) {
            let keys = if wanted == Wanted::Video { settings.video_shortcut } else { settings.shortcut };
            let _ = app.emit_to(windows::NOTEBOOK, PRESSED, keys);
        }
        note_box::press(app, wanted);
    };
    app.global_shortcut().on_shortcut(parse(keys)?, pressed).map_err(|_| taken(keys))
}

#[cfg(test)]
mod tests {
    use super::*;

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

    #[test]
    fn both_cant_be_the_same() {
        assert!(check("Alt+W", "Alt+Q", true).is_ok());
        assert!(check("Alt+W", "", false).is_ok());
        let problem = check("Shift+Alt+Q", "Alt+Shift+Q", true).unwrap_err().to_string();
        assert_eq!(problem, "Shift+Alt+Q is already the shortcut for an image. Choose another one for a video.");
    }

    #[test]
    fn with_two_each_asks_for_its_own() {
        let [q, w] = ["Alt+Q", "Alt+W"].map(|keys| parse(keys).unwrap());
        let one = Settings::default();
        let two = Settings { video_shortcut: "Alt+W".into(), ..Settings::default() };
        assert_eq!(wanted(&one, &q), Wanted::Either);
        assert_eq!((wanted(&two, &q), wanted(&two, &w)), (Wanted::Image, Wanted::Video));
    }
}
