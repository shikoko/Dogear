//! The shortcuts, from any app: for a note, which can be two, one for an image and one for a video, and for the step of
//! your test plan.

use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutEvent, ShortcutState};

use crate::capture::lock;
use crate::error::{Error, Result};
use crate::note_box::{self, Wanted};
use crate::settings::Settings;
use crate::state::{CHANGED, Dogear};
use crate::windows;

/// Tells the notebook which shortcut was pressed in it: Windows keeps those keys from the window itself.
const PRESSED: &str = "shortcut";

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Which {
    /// For a note. For an image, if there's another one for a video.
    Note,
    Video,
    Plan,
}

const ALL: [Which; 3] = [Which::Note, Which::Video, Which::Plan];

impl Which {
    /// Empty if there's none.
    fn keys(self, settings: &Settings) -> &str {
        match self {
            Self::Note => &settings.shortcut,
            Self::Video => &settings.video_shortcut,
            Self::Plan => &settings.plan_shortcut,
        }
    }

    fn set(self, settings: &mut Settings, keys: &str) {
        let place = match self {
            Self::Note => &mut settings.shortcut,
            Self::Video => &mut settings.video_shortcut,
            Self::Plan => &mut settings.plan_shortcut,
        };
        *place = keys.to_string();
    }

    fn what_for(self, two: bool) -> &'static str {
        match self {
            Self::Note if two => "an image",
            Self::Note => "a note",
            Self::Video => "a video",
            Self::Plan => "the test plan",
        }
    }
}

/// Turns on the shortcuts from the settings. The test plan's is only on while there's a plan to test, so that its keys
/// are yours the rest of the time. If one can't be turned on, the notebook says why.
pub fn settle(app: &AppHandle) {
    let dogear = app.state::<Dogear>();
    let _one = lock(&dogear.settling);
    let settings = dogear.settings();
    let testing = dogear.store.live_plan(None).is_some();
    let mut problems = Vec::new();
    for which in ALL {
        let keys = which.keys(&settings);
        let on = is_on(app, keys);
        if keys.is_empty() || on == (which != Which::Plan || testing) {
            continue;
        }
        if on {
            let _ = app.global_shortcut().unregister(keys);
        } else if let Err(problem) = register(app, keys) {
            problems.push(problem.to_string());
        }
    }
    let problems = problems.join(" ");
    let before = std::mem::replace(&mut *lock(&dogear.shortcut_problem), problems.clone());
    if before != problems {
        let _ = app.emit(CHANGED, ());
    }
}

fn is_on(app: &AppHandle, keys: &str) -> bool {
    !keys.is_empty() && app.global_shortcut().is_registered(keys)
}

/// Changes a shortcut. Only the one for a note can't be empty. If the new one can't be used, the old one carries on.
pub fn change(app: &AppHandle, new: &str, which: Which) -> Result<()> {
    let dogear = app.state::<Dogear>();
    let before = dogear.settings();
    check(new, which, &before)?;
    {
        let _one = lock(&dogear.settling);
        if !new.is_empty() && !is_on(app, new) {
            register(app, new)?;
        }
        let saved = dogear.change_settings(app, |settings| {
            which.set(settings, new);
            Ok(())
        });
        let now = dogear.settings();
        for unused in [which.keys(&before), new] {
            if is_on(app, unused) && !ALL.iter().any(|which| same(which.keys(&now), unused)) {
                let _ = app.global_shortcut().unregister(unused);
            }
        }
        saved?;
    }
    settle(app);
    Ok(())
}

fn parse(keys: &str) -> Result<Shortcut> {
    keys.parse().map_err(|_| Error::said(format!("{keys} can't be used as a shortcut. Choose another one.")))
}

fn same(one: &str, other: &str) -> bool {
    matches!((parse(one), parse(other)), (Ok(one), Ok(other)) if one == other)
}

/// It can be a shortcut, and isn't one of the others.
fn check(new: &str, which: Which, settings: &Settings) -> Result<()> {
    if new.is_empty() && which != Which::Note {
        return Ok(());
    }
    parse(new)?;
    match ALL.into_iter().find(|other| *other != which && same(new, other.keys(settings))) {
        Some(other) => {
            let two = settings.two_shortcuts() || which == Which::Video;
            let (other, this) = (other.what_for(two), which.what_for(two));
            Err(Error::said(format!("{new} is already the shortcut for {other}. Choose another one for {this}.")))
        }
        None => Ok(()),
    }
}

/// What these keys ask for, as things are set now.
fn wanted(settings: &Settings, pressed: &Shortcut) -> Wanted {
    let is = |which: Which| parse(which.keys(settings)).is_ok_and(|keys| keys == *pressed);
    if is(Which::Plan) {
        Wanted::Plan
    } else if !settings.two_shortcuts() {
        Wanted::Either
    } else if is(Which::Video) {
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
            let keys = match wanted {
                Wanted::Plan => settings.plan_shortcut,
                Wanted::Video => settings.video_shortcut,
                Wanted::Either | Wanted::Image => settings.shortcut,
            };
            let _ = app.emit_to(windows::NOTEBOOK, PRESSED, keys);
        }
        note_box::press(app, wanted);
    };
    let taken = |_| Error::said(format!("Another app already uses {keys}. Choose another shortcut."));
    app.global_shortcut().on_shortcut(parse(keys)?, pressed).map_err(taken)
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
    fn no_two_can_be_the_same() {
        let one = Settings::default();
        assert!(check("Alt+W", Which::Video, &one).is_ok() && check("Alt+W", Which::Note, &one).is_ok());
        let said = |new, which| check(new, which, &one).unwrap_err().to_string();
        assert_eq!(
            said("Alt+Q", Which::Video),
            "Alt+Q is already the shortcut for an image. Choose another one for a video."
        );
        assert_eq!(
            said("Alt+Q", Which::Plan),
            "Alt+Q is already the shortcut for a note. Choose another one for the test plan."
        );
        assert!(said("Alt+A", Which::Note).contains("for the test plan. Choose another one for a note."));
        let other = Settings { shortcut: "Alt+Shift+Q".into(), ..Settings::default() };
        assert!(check("Shift+Alt+Q", Which::Video, &other).is_err());
        // Only a note always has one.
        assert!(check("", Which::Plan, &one).is_ok() && check("", Which::Video, &one).is_ok());
        assert!(check("", Which::Note, &one).is_err());
    }

    #[test]
    fn each_asks_for_its_own() {
        let [q, w, a] = ["Alt+Q", "Alt+W", "Alt+A"].map(|keys| parse(keys).unwrap());
        let one = Settings::default();
        let two = Settings { video_shortcut: "Alt+W".into(), ..Settings::default() };
        assert_eq!((wanted(&one, &q), wanted(&one, &a)), (Wanted::Either, Wanted::Plan));
        assert_eq!(
            (wanted(&two, &q), wanted(&two, &w), wanted(&two, &a)),
            (Wanted::Image, Wanted::Video, Wanted::Plan)
        );
    }
}
