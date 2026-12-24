//! From pressing the shortcut to a saved note: what's kept at that moment, the small window
//! you type in, and what happens on Enter and Escape.

use std::sync::atomic::Ordering;
use std::thread;
use std::time::Instant;

use base64::Engine;
use base64::prelude::BASE64_STANDARD;
use chrono::{DateTime, Local};
use fast_image_resize::Resizer;
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};

use crate::capture::{self, Still, lock, small_jpeg};
use crate::error::{Error, Result};
use crate::note::Note;
use crate::save::{self, Kept};
use crate::state::{CHANGED, Dogear};
use crate::target::{self, Target};
use crate::windows;

/// Tells the note box that it's about something new.
const OPENED: &str = "note-box";
const PAUSED: &str = "Recording was paused, so there's no picture or clip.";
const TOO_SOON: &str = "The app had only just come to the front, so there's no clip.";
const JUST_ADDED: &str = "The app was only just added, so there's no clip.";

/// A note that's being written.
pub struct Pending {
    /// Tells one note from the next, for the window.
    number: i64,
    target: Target,
    pressed: DateTime<Local>,
    /// None for an app that isn't on the list: nothing of it is recorded.
    project: Option<String>,
    kept: Kept,
    problem: String,
}

/// What the note box shows.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct View {
    number: i64,
    exe: String,
    window: String,
    project: Option<String>,
    /// The picture, small, as an address an image can have.
    picture: String,
    /// How long the clip is, in seconds.
    seconds: f64,
    problem: String,
}

impl Pending {
    fn view(&self) -> View {
        View {
            number: self.number,
            exe: self.target.exe.clone(),
            window: self.target.title.clone(),
            project: self.project.clone(),
            picture: self.kept.still.as_ref().and_then(small).unwrap_or_default(),
            seconds: self.kept.length.as_secs_f64(),
            problem: self.problem.clone(),
        }
    }

    fn note(&self, text: &str) -> Note {
        Note {
            text: text.to_string(),
            app: self.target.exe.clone(),
            window: self.target.title.clone(),
            at: self.pressed.to_rfc3339(),
            clip_seconds: self.kept.length.as_secs_f64(),
            problem: self.problem.clone(),
            ..Note::default()
        }
    }

    /// Takes the full-size picture, or says why there isn't one.
    fn take_still(&mut self) {
        match capture::still(self.target.hwnd) {
            Ok(still) => self.kept.still = Some(still),
            Err(problem) => self.problem = format!("{} {problem}", self.problem).trim().to_string(),
        }
    }
}

fn small(still: &Still) -> Option<String> {
    let jpeg = small_jpeg(&mut Resizer::new(), &still.rgba, still.width, still.height).ok()?;
    Some(format!("data:image/jpeg;base64,{}", BASE64_STANDARD.encode(jpeg)))
}

/// The shortcut was pressed. This is the main thread, so only what can't wait happens here:
/// which window, and when.
pub fn press(app: &AppHandle) {
    let (now, pressed) = (Instant::now(), Local::now());
    // On Dogear's own windows it does nothing. Nor on the desktop and the taskbar, which
    // aren't an app.
    let Some(target) = target::front().filter(|t| t.pid != std::process::id() && t.exe != "explorer.exe") else {
        return;
    };
    let app = app.clone();
    thread::spawn(move || {
        let dogear = app.state::<Dogear>();
        if dogear.pressing.swap(true, Ordering::AcqRel) {
            return;
        }
        let _ = open(&app, &dogear, target, now, pressed);
        dogear.pressing.store(false, Ordering::Release);
    });
}

fn open(app: &AppHandle, dogear: &Dogear, target: Target, now: Instant, pressed: DateTime<Local>) -> Result<()> {
    // A note that's half written is brought back, never replaced.
    let writing = lock(&dogear.pending).as_ref().map(|pending| pending.target.hwnd);
    if let Some(hwnd) = writing {
        return windows::show_note(app, target::place(hwnd));
    }
    let hwnd = target.hwnd;
    let settings = dogear.settings();
    let project = settings.project(&target.exe).map(str::to_string);
    let mut pending = Pending {
        number: pressed.timestamp_millis(),
        target,
        pressed,
        project,
        kept: Kept::default(),
        problem: String::new(),
    };
    if pending.project.is_some() {
        if settings.paused {
            pending.problem = PAUSED.into();
        } else {
            (pending.kept.frames, pending.kept.length) = dogear.recorder.clip(hwnd, now);
            if pending.kept.frames.is_empty() {
                pending.problem = TOO_SOON.into();
            }
            pending.take_still();
        }
    }
    *lock(&dogear.pending) = Some(pending);
    app.emit_to(windows::NOTE, OPENED, ())?;
    windows::show_note(app, target::place(hwnd))
}

#[tauri::command(async)]
pub fn note_box(dogear: State<'_, Dogear>) -> Option<View> {
    lock(&dogear.pending).as_ref().map(Pending::view)
}

/// You said yes to recording this app: adds it to the list, and only then takes a picture.
#[tauri::command(async)]
pub fn add_and_note(app: AppHandle, dogear: State<'_, Dogear>, project: String) -> Result<Option<View>> {
    let Some(exe) = lock(&dogear.pending).as_ref().map(|pending| pending.target.exe.clone()) else {
        return Ok(None);
    };
    dogear.change_settings(&app, |settings| settings.add(&exe, &project))?;
    let settings = dogear.settings();
    let mut writing = lock(&dogear.pending);
    let Some(pending) = writing.as_mut() else { return Ok(None) };
    pending.project = settings.project(&exe).map(str::to_string);
    if settings.paused {
        pending.problem = PAUSED.into();
    } else {
        pending.problem = JUST_ADDED.into();
        pending.take_still();
    }
    Ok(Some(pending.view()))
}

/// Saves the words, puts the app back in front, and then saves the picture and the clip.
#[tauri::command(async)]
pub fn save_note(app: AppHandle, dogear: State<'_, Dogear>, text: String) -> Result<()> {
    let text = text.trim();
    if text.is_empty() {
        return Err(Error::said("Type what's wrong first."));
    }
    let mut writing = lock(&dogear.pending);
    let Some(pending) = writing.as_ref() else { return Err(Error::said("That note was already closed.")) };
    let Some(project) = &pending.project else { return Err(Error::said("Add the app first.")) };
    // If this fails, the note box stays open with what you typed.
    let made = dogear.store.create(project, &pending.note(text), pending.pressed)?;
    let saved = writing.take();
    drop(writing);
    let Some(Pending { target, kept, .. }) = saved else { return Ok(()) };
    close(&app, target.hwnd);
    let _ = app.emit(CHANGED, ());
    thread::spawn(move || {
        let dogear = app.state::<Dogear>();
        let _one = lock(&dogear.saving);
        // The words are safe. If the rest can't even be written down, the note was deleted.
        let _ = save::finish(&dogear.store, &made, &kept);
        let _ = app.emit(CHANGED, ());
    });
    Ok(())
}

#[tauri::command(async)]
pub fn discard_note(app: AppHandle) {
    discard(&app);
}

/// Throws the note away, with everything kept for it.
pub fn discard(app: &AppHandle) {
    let thrown = lock(&app.state::<Dogear>().pending).take();
    match thrown {
        Some(pending) => close(app, pending.target.hwnd),
        None => windows::hide_note(app),
    }
}

/// The app comes back first: Windows only lets the program in front choose what's next.
fn close(app: &AppHandle, hwnd: isize) {
    target::bring_back(hwnd);
    windows::hide_note(app);
}
