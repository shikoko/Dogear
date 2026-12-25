//! What the settings show about speaking, and ask of it, and what the note box asks while you talk.

use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering};
use std::thread;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};

use crate::error::Result;
use crate::speech::{can_speak, is_on};
use crate::speech_model::{self, PARAKEET};
use crate::state::{CHANGED, Dogear};
use crate::turns::lock;

/// Sent to the windows when something about speaking changed.
const SPEECH: &str = "speech";

/// How the download is going.
#[derive(Default)]
pub struct Getting {
    now: Mutex<Known>,
    stop: AtomicBool,
}

#[derive(Default)]
struct Known {
    downloading: bool,
    /// How much of it is here, in hundredths.
    percent: u64,
    problem: String,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Stage {
    Off,
    Downloading,
    On,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Speaking {
    stage: Stage,
    /// False for a Dogear that was built without the program that listens.
    supported: bool,
    percent: u64,
    /// How many bytes there are to download.
    size: u64,
    /// The one that was used last. Empty until you've talked.
    microphone: String,
    problem: String,
}

#[tauri::command(async)]
pub fn speaking(dogear: State<'_, Dogear>) -> Speaking {
    let on = is_on(dogear.store.root());
    let known = lock(&dogear.getting.now);
    Speaking {
        stage: match (known.downloading, on) {
            (true, _) => Stage::Downloading,
            (false, true) => Stage::On,
            (false, false) => Stage::Off,
        },
        supported: can_speak(),
        percent: known.percent,
        size: PARAKEET.size,
        microphone: lock(&dogear.speech.microphone).clone(),
        problem: known.problem.clone(),
    }
}

/// Downloads the model, which can take a while, so it goes on by itself.
#[tauri::command(async)]
pub fn turn_on_speaking(app: AppHandle, dogear: State<'_, Dogear>) {
    {
        let mut known = lock(&dogear.getting.now);
        if known.downloading || is_on(dogear.store.root()) {
            return;
        }
        *known = Known { downloading: true, ..Known::default() };
        dogear.getting.stop.store(false, Ordering::Release);
    }
    let _ = app.emit(SPEECH, ());
    // A thread of its own, as the ones that commands run on may not wait for the network.
    thread::spawn(move || {
        let dogear = app.state::<Dogear>();
        let result = speech_model::download(dogear.store.root(), &PARAKEET, |bytes| {
            let percent = (bytes * 100 / PARAKEET.size).min(100);
            let before = std::mem::replace(&mut lock(&dogear.getting.now).percent, percent);
            if before != percent {
                let _ = app.emit(SPEECH, ());
            }
            !dogear.getting.stop.load(Ordering::Acquire)
        });
        let problem = result.err().map(|problem| problem.to_string()).unwrap_or_default();
        *lock(&dogear.getting.now) = Known { problem, ..Known::default() };
        let _ = app.emit(SPEECH, ());
        // The note box can be open meanwhile.
        let _ = app.emit(CHANGED, ());
    });
}

/// Stops the download, or deletes the model.
#[tauri::command(async)]
pub fn turn_off_speaking(app: AppHandle, dogear: State<'_, Dogear>) -> Result<()> {
    dogear.getting.stop.store(true, Ordering::Release);
    if !lock(&dogear.getting.now).downloading {
        dogear.speech.stop();
        speech_model::delete(dogear.store.root())?;
        lock(&dogear.getting.now).problem.clear();
        app.emit(SPEECH, ())?;
    }
    Ok(())
}

/// The words to listen for that a model can't know, with commas between them.
#[tauri::command(async)]
pub fn set_spoken_names(app: AppHandle, dogear: State<'_, Dogear>, names: &str) -> Result<()> {
    dogear.change_settings(&app, |settings| {
        settings.spoken_names = apart(names);
        Ok(())
    })
}

fn apart(names: &str) -> Vec<String> {
    let mut all: Vec<String> = Vec::new();
    for name in names.split([',', ';', '\n']) {
        let name = name.split_whitespace().collect::<Vec<_>>().join(" ");
        if !name.is_empty() && !all.contains(&name) {
            all.push(name);
        }
    }
    all
}

/// You hold the key to talk. `number` tells this time from the one before.
#[tauri::command(async)]
pub fn listen_to_me(app: AppHandle, dogear: State<'_, Dogear>, number: u64) -> Result<()> {
    dogear.speech.listen(&app, number)
}

/// You let go of it.
#[tauri::command(async)]
pub fn write_it_down(dogear: State<'_, Dogear>) -> Result<()> {
    dogear.speech.write()
}

#[tauri::command(async)]
pub fn forget_it(dogear: State<'_, Dogear>) {
    dogear.speech.forget();
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_have_commas_between_them() {
        assert_eq!(
            apart(" Biscuit,Old  Mill,, Biscuit;Harrowmere\nTom "),
            ["Biscuit", "Old Mill", "Harrowmere", "Tom"]
        );
        assert!(apart(" , ").is_empty());
    }
}
