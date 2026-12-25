//! A line over the app you're in, for a few seconds, when a command ends while you're elsewhere. It never takes the
//! keyboard, and clicks go through it.

use std::sync::Mutex;
use std::thread;
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Manager, WebviewWindowBuilder};

use crate::error::Result;
use crate::runs::{Run, State};
use crate::state::Dogear;
use crate::turns::lock;
use crate::{target, windows};

const LABEL: &str = "strip";
const SHOWN_FOR: Duration = Duration::from_secs(7);

/// How a command ended, and at which step.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Told {
    #[serde(skip)]
    project: String,
    #[serde(skip)]
    name: String,
    #[serde(skip)]
    step: String,
    #[serde(skip)]
    number: u32,
    command: String,
    state: State,
    seconds: u64,
    /// What opens its step. Empty if you have no shortcut for that.
    shortcut: String,
}

impl Told {
    pub fn new(project: &str, name: &str, run: &Run) -> Self {
        Self {
            project: project.to_string(),
            name: name.to_string(),
            step: run.step.clone(),
            number: run.number,
            command: run.command.clone(),
            state: run.state,
            seconds: run.seconds,
            shortcut: String::new(),
        }
    }
}

/// What it says while it's there.
#[derive(Default)]
pub struct Strip(Mutex<Option<Told>>);

impl Strip {
    pub fn now(&self) -> Option<Told> {
        lock(&self.0).clone()
    }
}

/// Says it over the app in front. If one of Dogear's windows is there, you see it in that one.
pub fn tell(app: &AppHandle, told: Told) {
    let front = target::front();
    if front.as_ref().is_some_and(|front| front.pid == std::process::id()) || windows::note_showing(app) {
        return;
    }
    let dogear = app.state::<Dogear>();
    let plan = dogear.store.plan(&told.project, &told.name);
    let shortcut = plan.ok().filter(|plan| plan.is_live()).map(|_| dogear.settings().plan_shortcut);
    let told = Told { shortcut: shortcut.unwrap_or_default(), ..told };
    *lock(&dogear.strip.0) = Some(told.clone());
    let about = front.and_then(|front| target::place(front.hwnd));
    if show(app, about).is_err() {
        close(app);
        return;
    }
    thread::sleep(SHOWN_FOR);
    // Another command can have ended since.
    if dogear.strip.now().as_ref() == Some(&told) {
        close(app);
    }
}

fn show(app: &AppHandle, about: Option<windows::Edges>) -> Result<()> {
    if app.get_webview_window(LABEL).is_some() {
        close_window(app);
    }
    let config = app.config().app.windows.iter().find(|window| window.label == LABEL);
    let Some(config) = config else { return Ok(()) };
    let window = WebviewWindowBuilder::from_config(app, config)?.build()?;
    window.set_ignore_cursor_events(true)?;
    windows::put_in_corner(&window, about, (config.width, config.height))?;
    // Tauri's own way of showing a window takes the keyboard.
    target::show_quietly(window.hwnd()?.0 as isize);
    Ok(())
}

fn close_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(LABEL) {
        let _ = window.destroy();
    }
}

fn close(app: &AppHandle) {
    *lock(&app.state::<Dogear>().strip.0) = None;
    close_window(app);
}

/// The shortcut for the test plan was pressed while the line was there: goes to the step it's about.
pub fn go_there(app: &AppHandle) {
    let dogear = app.state::<Dogear>();
    if let Some(told) = dogear.strip.now() {
        let _ = dogear.store.go_to_step(&told.project, &told.name, &told.step);
        close(app);
    }
}
