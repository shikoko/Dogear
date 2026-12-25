//! The command of a test plan that's running now, from pressing its button to how it ended. There's only ever one, and it
//! goes on while Dogear's windows are closed.

use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use chrono::{Local, SecondsFormat, TimeDelta};
use tauri::{AppHandle, Emitter, Manager};

use crate::error::{Error, Result};
use crate::printed::{Line, excerpt};
use crate::run_line::hidden;
use crate::runner::{self, Ended, Output, Running};
use crate::runs::{Run, State, commands};
use crate::state::Dogear;
use crate::turns::lock;
use crate::{code_folder, strip, told, windows};

/// Sent to the windows when a command starts, prints something or ends.
pub const RUN: &str = "run";
/// It can print a lot. This is often enough to read along.
const TELL_EVERY: Duration = Duration::from_millis(250);
/// How long Quit waits for a command that it stopped.
const QUITTING: Duration = Duration::from_secs(5);

/// Which command, as it was on the screen when you pressed its button.
pub struct Asked {
    pub project: String,
    pub name: String,
    pub key: String,
    pub command: String,
}

#[derive(Default)]
pub struct Now(Mutex<Option<Live>>);

struct Live {
    project: String,
    name: String,
    run: Run,
    started: Instant,
    output: Arc<Output>,
    stop: Arc<AtomicBool>,
}

/// What it does now.
pub struct SoFar {
    pub number: u32,
    pub lines: usize,
    pub last: Vec<Line>,
    /// When it last printed something.
    pub heard: String,
}

impl Now {
    /// The command, whatever plan it's from. Empty if none is running.
    pub fn command(&self) -> String {
        lock(&self.0).as_ref().map(|live| live.run.command.clone()).unwrap_or_default()
    }

    /// `read` gives this plan's runs from the disk, which don't change in the meantime.
    pub fn with<T>(&self, project: &str, name: &str, read: impl FnOnce(Option<SoFar>) -> T) -> T {
        let live = lock(&self.0);
        let live = live.as_ref().filter(|live| live.project == project && live.name == name);
        read(live.map(|live| {
            let (lines, last, silent) = live.output.so_far();
            let heard = Local::now() - TimeDelta::from_std(silent).unwrap_or_default();
            let heard = heard.to_rfc3339_opts(SecondsFormat::Millis, false);
            SoFar { number: live.run.number, lines, last, heard }
        }))
    }

    pub fn is_of(&self, project: &str, name: &str) -> bool {
        lock(&self.0).as_ref().is_some_and(|live| live.project == project && live.name == name)
    }

    pub fn stop(&self) {
        if let Some(live) = lock(&self.0).as_ref() {
            live.stop.store(true, Ordering::Release);
        }
    }

    /// Before Dogear closes.
    pub fn stop_and_wait(&self) {
        self.stop();
        let asked = Instant::now();
        while lock(&self.0).is_some() && asked.elapsed() < QUITTING {
            thread::sleep(Duration::from_millis(20));
        }
    }
}

/// You pressed its button. It only runs if it's still what the plan says, in the folder you chose.
pub fn start(app: &AppHandle, asked: Asked) -> Result<()> {
    let dogear = app.state::<Dogear>();
    let (run, folder) = check(&dogear, &asked)?;
    let mut now = lock(&dogear.command.0);
    if let Some(live) = now.as_ref() {
        return Err(Error::said(format!("`{}` is still running. Stop it, or wait until it ends.", live.run.command)));
    }
    let Asked { project, name, command, .. } = asked;
    let (run, file) = dogear.store.start_run(&project, &name, run)?;
    match runner::start(&command, &folder, file) {
        Ok(running) => {
            let (output, stop) = (running.output(), Arc::new(AtomicBool::new(false)));
            let live = Live { project, name, run, started: Instant::now(), output, stop };
            *now = Some(live);
            drop(now);
            let app = app.clone();
            thread::spawn(move || follow(&app, running));
        }
        Err(problem) => {
            let excerpt = vec![Line { number: 1, text: problem.to_string(), error: true }];
            let run = Run { state: State::Failed, lines: 1, errors: vec![1], excerpt, ..run };
            std::fs::write(dogear.store.printed_file(&project, &name, run.number)?, problem.to_string())?;
            dogear.store.end_run(&project, &name, &run)?;
        }
    }
    app.emit(RUN, ())?;
    Ok(())
}

/// The run as it starts, and where.
fn check(dogear: &Dogear, asked: &Asked) -> Result<(Run, PathBuf)> {
    let plan = dogear.store.plan(&asked.project, &asked.name)?;
    let step = plan.step(&asked.key).filter(|step| commands(step).any(|command| *command == asked.command));
    let step = step.ok_or_else(|| Error::said("The plan changed. Look at the command again before you run it."))?;
    if let Some(it) = hidden(&asked.command) {
        let words = format!(
            "This command has a character that can't be seen (U+{:04X}), so Dogear doesn't run it.",
            u32::from(it)
        );
        return Err(Error::said(words));
    }
    let settings = dogear.settings();
    let folder = settings.folders.get(&asked.project).ok_or_else(|| Error::said("Choose where the code is first."))?;
    let path = code_folder::check(folder)?;
    let run = Run {
        step: step.key.clone(),
        command: asked.command.clone(),
        again: step.again.clone(),
        folder: folder.clone(),
        branch: told::branch(&path).unwrap_or_default(),
        at: Local::now().to_rfc3339(),
        ..Run::default()
    };
    Ok((run, path))
}

/// Waits for it, tells the windows about it, and writes down how it ended.
fn follow(app: &AppHandle, running: Running) {
    let dogear = app.state::<Dogear>();
    let Some(stop) = lock(&dogear.command.0).as_ref().map(|live| live.stop.clone()) else { return };
    let output = running.output();
    let (mut told, mut seen) = (Instant::now(), Vec::new());
    let ended = running.wait(&stop, || {
        if told.elapsed() >= TELL_EVERY && windows::any_showing(app) {
            let (_, last, _) = output.so_far();
            if last != seen {
                (told, seen) = (Instant::now(), last);
                let _ = app.emit(RUN, ());
            }
        }
    });
    let mut now = lock(&dogear.command.0);
    let Some(live) = now.take() else { return };
    let run = as_it_ended(&dogear, &live, ended);
    // The plan can be gone by now. Then nobody asks how it went.
    let _ = dogear.store.end_run(&live.project, &live.name, &run);
    drop(now);
    let _ = app.emit(RUN, ());
    if run.state != State::Stopped {
        strip::tell(app, strip::Told::new(&live.project, &live.name, &run));
    }
}

fn as_it_ended(dogear: &Dogear, live: &Live, ended: Result<Ended>) -> Run {
    let seconds = live.started.elapsed().as_secs();
    let run = Run { seconds, ..live.run.clone() };
    let ended = match ended {
        Ok(ended) => ended,
        Err(problem) => {
            let excerpt = vec![Line { number: 1, text: problem.to_string(), error: true }];
            return Run { state: State::Failed, excerpt, ..run };
        }
    };
    let state = match ended.code {
        Some(0) => State::Worked,
        Some(_) => State::Failed,
        None => State::Stopped,
    };
    let file = dogear.store.printed_file(&live.project, &live.name, run.number);
    let excerpt = file.and_then(|file| excerpt(&file, &ended.whole, state == State::Failed)).unwrap_or_default();
    Run { state, code: ended.code, lines: ended.whole.lines, errors: ended.whole.errors, excerpt, ..run }
}
