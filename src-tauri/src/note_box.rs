//! From pressing the shortcut to a saved note: what's kept at that moment, the small window
//! you type in, and what happens on Enter and Escape.

use std::sync::atomic::Ordering;
use std::thread;
use std::time::{Duration, Instant};

use chrono::{DateTime, Local, TimeDelta};
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};

use crate::capture::{self, lock};
use crate::clip;
use crate::error::{Error, Result};
use crate::note::Note;
use crate::preview;
use crate::save::{self, Kept};
use crate::state::{CHANGED, Dogear};
use crate::target::{self, Target};
use crate::windows;

/// Tells the note box that it's about something new.
const OPENED: &str = "note-box";
const PAUSED: &str = "Recording was paused, so there's no image or video.";
/// Pressed again this soon, it's a video, even if the note box wasn't ready yet.
const TWICE: TimeDelta = TimeDelta::milliseconds(1500);
const TOO_SOON: &str = "The app had only just come to the front, so there's no video.";
const JUST_ADDED: &str = "The app was only just added, so there's no video.";

/// A note that's being written.
pub struct Pending {
    /// Tells one note from the next, for the window.
    number: i64,
    target: Target,
    pressed: DateTime<Local>,
    /// None for an app that isn't on the list: nothing of it is recorded.
    project: Option<String>,
    /// The shortcut was pressed again: the clip is wanted too, not only the picture.
    video: bool,
    kept: Kept,
    /// Why a video would have no clip, or a short one.
    no_clip: String,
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
    video: bool,
    /// What switches between an image and a video.
    shortcut: String,
    /// The picture, small, as an address an image can have.
    picture: String,
    /// A few pictures from the clip, very small, in order.
    strip: Vec<String>,
    /// How long the clip is, in seconds.
    seconds: f64,
    problem: String,
}

impl Pending {
    fn view(&self, shortcut: String) -> View {
        let strip = clip::strip(&self.kept.frames, self.kept.length);
        View {
            number: self.number,
            exe: self.target.exe.clone(),
            window: self.target.title.clone(),
            project: self.project.clone(),
            video: self.video,
            shortcut,
            picture: self.kept.still.as_ref().and_then(preview::small).unwrap_or_default(),
            strip: strip.iter().filter_map(|jpeg| preview::tiny(jpeg)).collect(),
            seconds: self.kept.length.as_secs_f64(),
            problem: self.problem(),
        }
    }

    fn note(&self, text: &str) -> Note {
        Note {
            text: text.to_string(),
            app: self.target.exe.clone(),
            window: self.target.title.clone(),
            at: self.pressed.to_rfc3339(),
            clip_seconds: if self.video { self.kept.length.as_secs_f64() } else { 0.0 },
            problem: self.problem(),
            ..Note::default()
        }
    }

    /// What's missing. An image has no clip to miss.
    fn problem(&self) -> String {
        let no_clip = if self.video { self.no_clip.as_str() } else { "" };
        format!("{no_clip} {}", self.problem).trim().to_string()
    }

    /// Takes the full-size picture, or says why there isn't one.
    fn take_still(&mut self) {
        match capture::still(self.target.hwnd) {
            Ok(still) => self.kept.still = Some(still),
            Err(problem) => self.problem = problem.to_string(),
        }
    }
}

/// The shortcut was pressed. This is the main thread, so only what can't wait happens here:
/// which window, and when.
pub fn press(app: &AppHandle) {
    let (now, pressed) = (Instant::now(), Local::now());
    let front = target::front();
    let app = app.clone();
    thread::spawn(move || {
        let dogear = app.state::<Dogear>();
        if dogear.pressing.swap(true, Ordering::AcqRel) {
            // Pressed twice so quickly that the note box isn't open yet.
            dogear.pressed_again.store(true, Ordering::Release);
            return;
        }
        dogear.pressed_again.store(false, Ordering::Release);
        let _ = pressed_in(&app, &dogear, front, now, pressed);
        dogear.pressing.store(false, Ordering::Release);
        if dogear.pressed_again.swap(false, Ordering::AcqRel) {
            switch(&app, &dogear);
        }
    });
}

fn pressed_in(
    app: &AppHandle,
    dogear: &Dogear,
    front: Option<Target>,
    now: Instant,
    pressed: DateTime<Local>,
) -> Result<()> {
    let ours = front.as_ref().is_some_and(|front| front.pid == std::process::id());
    let writing = lock(&dogear.pending).as_ref().map(|pending| (pending.target.hwnd, pending.pressed));
    if let Some((hwnd, first)) = writing {
        // Pressed again in the note box, or before it was ready to type in.
        if ours || pressed - first < TWICE {
            switch(app, dogear);
        }
        // A note that's half written is brought back, never replaced.
        return windows::show_note(app, target::place(hwnd));
    }
    // On Dogear's own windows it does nothing. Nor on the desktop and the taskbar, which
    // aren't an app.
    match front.filter(|front| !ours && front.exe != "explorer.exe") {
        Some(target) => open(app, dogear, target, now, pressed),
        None => Ok(()),
    }
}

/// Why the clip is shorter than it's set to be. Recording starts again after you've been in
/// another window, so soon after that there isn't much of it.
fn cut_short(recorded: Duration, wanted: Duration) -> String {
    let seconds = recorded.as_secs_f64().round();
    if recorded + Duration::from_secs(1) >= wanted {
        String::new()
    } else if seconds < 1.0 {
        TOO_SOON.into()
    } else {
        let s = if seconds == 1.0 { "" } else { "s" };
        format!("This window had only been in front for {seconds} second{s}, so the video is that short.")
    }
}

/// From an image to a video, and back.
fn switch(app: &AppHandle, dogear: &Dogear) {
    if let Some(pending) = lock(&dogear.pending).as_mut().filter(|pending| pending.project.is_some()) {
        pending.video = !pending.video;
    }
    let _ = app.emit_to(windows::NOTE, OPENED, ());
}

#[tauri::command(async)]
pub fn switch_note(app: AppHandle, dogear: State<'_, Dogear>) {
    switch(&app, &dogear);
}

/// Keeps what's needed for either an image or a video, and opens the note box.
fn open(app: &AppHandle, dogear: &Dogear, target: Target, now: Instant, pressed: DateTime<Local>) -> Result<()> {
    let hwnd = target.hwnd;
    let settings = dogear.settings();
    let project = settings.project(&target.exe).map(str::to_string);
    let mut pending = Pending {
        number: pressed.timestamp_millis(),
        target,
        pressed,
        project,
        video: false,
        kept: Kept::default(),
        no_clip: String::new(),
        problem: String::new(),
    };
    if pending.project.is_some() {
        if settings.paused {
            pending.problem = PAUSED.into();
        } else {
            (pending.kept.frames, pending.kept.length) = dogear.recorder.clip(hwnd, now);
            let recorded = if pending.kept.frames.is_empty() { Duration::ZERO } else { pending.kept.length };
            pending.no_clip = cut_short(recorded, Duration::from_secs(settings.seconds));
            pending.take_still();
        }
    }
    *lock(&dogear.pending) = Some(pending);
    app.emit_to(windows::NOTE, OPENED, ())?;
    windows::show_note(app, target::place(hwnd))
}

#[tauri::command(async)]
pub fn note_box(dogear: State<'_, Dogear>) -> Option<View> {
    let shortcut = dogear.settings().shortcut;
    lock(&dogear.pending).as_ref().map(|pending| pending.view(shortcut))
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
        pending.no_clip = JUST_ADDED.into();
        pending.take_still();
    }
    Ok(Some(pending.view(settings.shortcut)))
}

/// Saves the words, puts the app back in front, and then saves the picture, and the clip if
/// it's wanted.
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
    let Some(Pending { target, mut kept, video, .. }) = saved else { return Ok(()) };
    if !video {
        kept.frames.clear();
    }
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

#[cfg(test)]
mod tests {
    use super::*;

    fn pending(video: bool, no_clip: &str) -> Pending {
        Pending {
            number: 1,
            target: Target { hwnd: 0, pid: 0, exe: "a.exe".into(), title: "A".into() },
            pressed: Local::now(),
            project: Some("A".into()),
            video,
            kept: Kept { length: Duration::from_secs(10), ..Kept::default() },
            no_clip: no_clip.into(),
            problem: "The picture failed.".into(),
        }
    }

    #[test]
    fn an_image_says_nothing_about_a_clip() {
        let note = pending(false, TOO_SOON).note("Hi");
        assert_eq!((note.clip_seconds, note.problem.as_str()), (0.0, "The picture failed."));
    }

    #[test]
    fn a_short_video_says_why() {
        let after = |ms| cut_short(Duration::from_millis(ms), Duration::from_secs(10));
        assert_eq!((after(10_000).as_str(), after(9_200).as_str(), after(300).as_str()), ("", "", TOO_SOON));
        assert!(after(2_080).contains("for 2 seconds,") && after(1_000).contains("for 1 second,"));
    }

    #[test]
    fn a_video_says_why_it_has_no_clip() {
        assert_eq!(pending(true, "").note("Hi").clip_seconds, 10.0);
        assert_eq!(pending(true, TOO_SOON).note("Hi").problem, format!("{TOO_SOON} The picture failed."));
    }
}
