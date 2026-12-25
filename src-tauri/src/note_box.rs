//! From pressing the shortcut to a saved note: what's kept at that moment, the small window
//! you type in, and what happens on Enter and Escape.

use std::sync::atomic::Ordering;
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

use chrono::{DateTime, Local, TimeDelta};
use tauri::{AppHandle, Emitter, Manager, State};

use crate::capture::{AFTER, Recorded};
use crate::error::{Error, Result};
use crate::marks::Mark;
use crate::pending::{JUST_ADDED, NOT_LISTED, PAUSED, Pending, View, cut_short};
use crate::plans::Wrong;
use crate::ring::ClipFrame;
use crate::save::{self, Kept};
use crate::settings::Settings;
use crate::speech;
use crate::state::{CHANGED, Dogear};
use crate::step_box;
use crate::strip;
use crate::target::{self, Target};
use crate::told::{self, Told};
use crate::turns::lock;
use crate::windows::{self, Room};

/// Tells the note box that it's about something new.
pub const OPENED: &str = "note-box";
/// Pressed again this soon, it's a video, even if the note box wasn't ready yet.
const TWICE: TimeDelta = TimeDelta::milliseconds(1500);

/// What a shortcut asks for.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Wanted {
    /// The only shortcut: an image at first, and then from one to the other.
    Either,
    Image,
    Video,
    /// The step of the test plan you're on.
    Plan,
}

/// A shortcut was pressed. This is the main thread, so only what can't wait happens here:
/// which window, and when.
pub fn press(app: &AppHandle, wanted: Wanted) {
    let (now, pressed) = (Instant::now(), Local::now());
    let front = target::front();
    let app = app.clone();
    thread::spawn(move || {
        let dogear = app.state::<Dogear>();
        if dogear.pressing.swap(true, Ordering::AcqRel) {
            // Pressed twice so quickly that the note box isn't open yet.
            *lock(&dogear.pressed_again) = Some(wanted);
            return;
        }
        *lock(&dogear.pressed_again) = None;
        let _ = pressed_in(&app, &dogear, front, wanted, (now, pressed));
        dogear.pressing.store(false, Ordering::Release);
        let again = lock(&dogear.pressed_again).take();
        if let Some(wanted) = again {
            switch(&app, &dogear, wanted);
        }
    });
}

fn pressed_in(
    app: &AppHandle,
    dogear: &Dogear,
    front: Option<Target>,
    wanted: Wanted,
    (now, pressed): (Instant, DateTime<Local>),
) -> Result<()> {
    let ours = front.as_ref().is_some_and(|front| front.pid == std::process::id());
    let step_showing = lock(&dogear.pending).as_ref().is_some_and(|pending| pending.reading);
    // Without the keyboard it's given that instead. Another window of Dogear's can have it.
    let has_keys = front.as_ref().is_some_and(|front| windows::is_note(app, front.hwnd));
    if step_showing && has_keys && wanted == Wanted::Plan {
        discard(app);
        return Ok(());
    }
    let writing = lock(&dogear.pending)
        .as_ref()
        // From somewhere else it's about what's there now, and a step has nothing typed in it to lose.
        .filter(|_| !step_showing || ours)
        .map(|pending| (pending.target.hwnd, pending.pressed, pending.needs()));
    if let Some((hwnd, first, needs)) = writing {
        // Pressed again in the note box, or before it was ready to type in.
        if ours || pressed - first < TWICE {
            switch(app, dogear, wanted);
        }
        // A note that's half written is brought back, never replaced.
        return windows::show_note(app, target::place(hwnd), needs);
    }
    if ours {
        return Ok(());
    }
    // The desktop and the taskbar aren't an app, so there's no note about them. You can read a step there.
    let target = front.filter(|front| wanted == Wanted::Plan || front.exe != "explorer.exe");
    match target.or_else(|| (wanted == Wanted::Plan).then(Target::none)) {
        Some(target) => open(app, dogear, target, wanted, (now, pressed)),
        None => Ok(()),
    }
}

/// From an image to a video, or back. From a step, to a note about it.
fn switch(app: &AppHandle, dogear: &Dogear, wanted: Wanted) {
    if let Some(pending) = lock(&dogear.pending).as_mut() {
        if pending.reading && wanted != Wanted::Plan {
            write_on(app, dogear, pending, false);
            pending.video = wanted == Wanted::Video && pending.project.is_some();
        } else {
            pending.want(wanted);
        }
    }
    let _ = app.emit_to(windows::NOTE, OPENED, ());
}

/// From the step to a note about it. It's about how the app is now, so if you did something there since the box opened,
/// what was kept then is too old.
pub fn write_on(app: &AppHandle, dogear: &Dogear, pending: &mut Pending, wrong: bool) {
    step_box::write(&dogear.store, pending, wrong);
    if std::mem::take(&mut pending.went_on) && pending.project.is_some() {
        pending.pressed = Local::now();
        keep(app, dogear, pending, &dogear.settings(), Instant::now());
    }
}

/// You did something in the app while its step was showing.
pub fn went_on(app: &AppHandle) {
    if let Some(pending) = lock(&app.state::<Dogear>().pending).as_mut() {
        pending.went_on = true;
    }
}

#[tauri::command(async)]
pub fn switch_note(app: AppHandle, dogear: State<'_, Dogear>) {
    switch(&app, &dogear, Wanted::Either);
}

/// Makes the note box large, to draw on the picture, and small again.
#[tauri::command(async)]
pub fn draw_on_note(app: AppHandle, dogear: State<'_, Dogear>, drawing: bool) -> Result<()> {
    let mut writing = lock(&dogear.pending);
    let Some(pending) = writing.as_mut() else { return Ok(()) };
    pending.drawing = drawing;
    let (hwnd, needs) = (pending.target.hwnd, pending.needs());
    drop(writing);
    windows::show_note(&app, target::place(hwnd), needs)
}

/// Makes the small box as tall as the step in it needs, or as tall as it is for a note. You may be in the app meanwhile,
/// so it doesn't take the keyboard.
#[tauri::command(async)]
pub fn fit_note(app: AppHandle, dogear: State<'_, Dogear>, height: f64) -> Result<()> {
    let mut writing = lock(&dogear.pending);
    let Some(pending) = writing.as_mut().filter(|pending| !pending.drawing) else { return Ok(()) };
    pending.height = height;
    drop(writing);
    windows::fit_note(&app, height)
}

/// Keeps what's needed for either an image or a video, and opens the note box.
fn open(
    app: &AppHandle,
    dogear: &Dogear,
    target: Target,
    wanted: Wanted,
    (now, pressed): (Instant, DateTime<Local>),
) -> Result<()> {
    let hwnd = target.hwnd;
    let settings = dogear.settings();
    let project = settings.project(&target.exe).map(str::to_string);
    if wanted == Wanted::Plan {
        strip::go_there(app);
    }
    let step = step_box::step_for(&dogear.store, project.as_deref(), wanted);
    if wanted == Wanted::Plan && step.is_none() {
        return Ok(());
    }
    let mut pending = Pending {
        number: pressed.timestamp_millis(),
        target,
        pressed,
        project,
        video: wanted == Wanted::Video,
        kept: Kept::default(),
        whole: None,
        told: Told::default(),
        no_clip: String::new(),
        problem: String::new(),
        drawing: false,
        height: 0.0,
        step,
        reading: wanted == Wanted::Plan,
        went_on: false,
    };
    if pending.project.is_none() && pending.reading {
        pending.problem = NOT_LISTED.into();
    }
    if pending.project.is_some() {
        keep(app, dogear, &mut pending, &settings, now);
    }
    *lock(&dogear.pending) = Some(pending);
    app.emit_to(windows::NOTE, OPENED, ())?;
    windows::show_note(app, target::place(hwnd), Room::Small(0.0))
}

/// Keeps how the app is now: its picture, its last seconds, and what it says about itself.
fn keep(app: &AppHandle, dogear: &Dogear, pending: &mut Pending, settings: &Settings, now: Instant) {
    (pending.kept, pending.whole, pending.told) = (Kept::default(), None, Told::default());
    (pending.no_clip, pending.problem) = (String::new(), String::new());
    if settings.paused {
        pending.problem = PAUSED.into();
        return;
    }
    let (hwnd, pid) = (pending.target.hwnd, pending.target.pid);
    let told = thread::spawn(move || told::live_folder().map(|live| told::by(&live, pid)));
    let wanted = Duration::from_secs(settings.seconds);
    let recorded = dogear.recorder.recorded(hwnd);
    if let Some(recorded) = &recorded {
        (pending.kept.frames, pending.kept.length) = recorded.clip(now, wanted);
    }
    pending.whole = Some(whole(app.clone(), hwnd, recorded, now, wanted));
    let recorded = if pending.kept.frames.is_empty() { Duration::ZERO } else { pending.kept.length };
    pending.no_clip = cut_short(recorded, wanted);
    pending.take_still();
    pending.told = told.join().ok().flatten().unwrap_or_default();
}

/// The clip with the seconds after the shortcut too. What happens next is often the point, and
/// the app goes on being recorded while you type.
fn whole(
    app: AppHandle,
    hwnd: isize,
    recorded: Option<Recorded>,
    pressed: Instant,
    before: Duration,
) -> JoinHandle<(Vec<ClipFrame>, Duration)> {
    thread::spawn(move || {
        let end = pressed + AFTER;
        thread::sleep(end.saturating_duration_since(Instant::now()));
        // The recording may only have started after the shortcut.
        let recorded = recorded.or_else(|| app.state::<Dogear>().recorder.recorded(hwnd));
        recorded.map(|recorded| recorded.clip(end, before + AFTER)).unwrap_or_default()
    })
}

#[tauri::command(async)]
pub fn note_box(app: AppHandle, dogear: State<'_, Dogear>) -> Option<View> {
    let settings = dogear.settings();
    let view = lock(&dogear.pending).as_ref().map(|pending| step_box::view(&dogear.store, pending, &settings));
    view.map(|view| with_talk(&app, &dogear, view))
}

/// Says if you can talk, and gets ready for it, unless it's a step that's showing.
fn with_talk(app: &AppHandle, dogear: &Dogear, mut view: View) -> View {
    view.talk = speech::is_on(dogear.store.root());
    if view.talk && view.plan.is_none() {
        let app = app.clone();
        thread::spawn(move || app.state::<Dogear>().speech.get_ready(&app));
    }
    view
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
    Ok(Some(with_talk(&app, &dogear, pending.view(&settings))))
}

/// Saves the words, puts the app back in front, and then saves the picture, and the clip if
/// it's wanted.
#[tauri::command(async)]
pub fn save_note(app: AppHandle, dogear: State<'_, Dogear>, text: String, marks: Vec<Mark>) -> Result<()> {
    let text = text.trim();
    if text.is_empty() {
        return Err(Error::said("Type what's wrong first."));
    }
    let mut writing = lock(&dogear.pending);
    let Some(pending) = writing.as_ref() else { return Err(Error::said("That note was already closed.")) };
    let Some(project) = pending.goes_to() else { return Err(Error::said("Add the app first.")) };
    // If this fails, the note box stays open with what you typed.
    let mut note = pending.note(text);
    if pending.kept.still.is_some() {
        note.marks = marks.into_iter().map(Mark::tidy).collect();
    }
    let made = match &pending.step {
        Some(step) if step.wrong => dogear.store.wrong_at(project, &step.plan, &step.key, &note, pending.pressed)?,
        _ => Wrong::New(Box::new(dogear.store.create(project, &note, pending.pressed)?)),
    };
    let project = project.to_string();
    let saved = writing.take();
    drop(writing);
    let Some(mut saved) = saved else { return Ok(()) };
    close(&app, saved.target.hwnd);
    let _ = app.emit(CHANGED, ());
    thread::spawn(move || {
        let dogear = app.state::<Dogear>();
        let _saving = dogear.saving.start();
        // The picture first, as the clip takes longer, and may have to wait for the clip of another note.
        // The words are safe. If the rest can't even be written down, the note was deleted.
        let store = &dogear.store;
        let _ = match made {
            Wrong::New(made) => save::at_once(store, &made, saved.so_far()).and_then(|()| {
                let _ = app.emit(CHANGED, ());
                let _one = dogear.saving.one_clip();
                save::clip(store, &made, &saved.finished())
            }),
            Wrong::SentBack(id) => {
                save::again_at_once(store, &project, &id, saved.so_far(), &note.marks).and_then(|number| {
                    let _ = app.emit(CHANGED, ());
                    let _one = dogear.saving.one_clip();
                    save::again_clip(store, &project, &id, &saved.finished(), number)
                })
            }
        };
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

/// Closes the box if it shows a step. Another window is in front by then.
pub fn leave_step(app: &AppHandle) {
    let reading = lock(&app.state::<Dogear>().pending).take_if(|pending| pending.reading);
    if reading.is_some() {
        windows::hide_note(app);
    }
}

/// The app comes back first: Windows only lets the program in front choose what's next.
fn close(app: &AppHandle, hwnd: isize) {
    target::bring_back(hwnd);
    windows::hide_note(app);
}
