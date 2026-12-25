//! Asks a running app to do something: to take you somewhere (there.rs), or to run a command (in_app.rs). Dogear writes a
//! file beside the app's live file (told.rs). The app deletes it, does what it says, and says in its live file how it went.
//! `docs/telling-dogear.md` describes it.
//!
//! It only happens when you press a button or a key. An AI can't ask for it, and there's no MCP tool for it.

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::thread;
use std::time::{Duration, Instant};

use chrono::Local;
use serde_json::{Map, Value, json};

use crate::error::{Error, Result};
use crate::running::{self, Running};
use crate::settings::Settings;
use crate::store::write_whole;
use crate::turns::lock;
use crate::{target, told};

/// An app writes its live file twice a second. This leaves time for a slow moment.
const ANSWERS_IN: Duration = Duration::from_secs(5);
const LOOK_EVERY: Duration = Duration::from_millis(100);
/// The most of the app's own words that are shown.
const LONGEST: usize = 200;

/// The notebook and the small box can both ask, and an app has one file to read it in.
static ASKING: Mutex<()> = Mutex::new(());

/// What an app can be asked for.
pub struct Kind {
    /// The file is `<its process id>.<this>.json`.
    file: &'static str,
    /// What the file calls what you want.
    wants: &'static str,
    /// Where the live file says how it went.
    answer: &'static str,
}

pub const GO: Kind = Kind { file: "go", wants: "place", answer: told::WENT };
pub const RUN: Kind = Kind { file: "run", wants: "command", answer: told::RAN };

/// What went wrong, without the app's name.
#[derive(Debug, PartialEq, Eq)]
enum Problem {
    /// It has a reason of its own.
    Said(String),
    NoAnswer,
}

/// The first app of this project that can do it, or None if the ones that are running can't.
pub fn first(settings: &Settings, project: &str, can: impl Fn(&Running) -> bool) -> Result<Option<(PathBuf, u32)>> {
    let live = told::live_folder().ok_or_else(|| Error::said("Your own folder couldn't be found."))?;
    let mut apps = running::said_in(&live, settings, target::program);
    apps.retain(|(_, app)| app.project == project);
    if apps.is_empty() {
        let name = settings.name_of(project);
        return Err(Error::said(format!("{name} isn't running, or doesn't tell Dogear where you are. Open it first.")));
    }
    Ok(apps.into_iter().find(|(_, app)| can(app)).map(|(pid, _)| (live, pid)))
}

/// Asks the app with this process id, and waits until it has done it. `couldnt` says what the app couldn't do.
pub fn ask(live: &Path, pid: u32, kind: &Kind, wants: Value, name: &str, couldnt: &str) -> Result<()> {
    let _turn = lock(&ASKING);
    let id = Local::now().timestamp_millis().to_string();
    wait_for(live, pid, kind, &id, wants, ANSWERS_IN)?.map_err(|problem| match problem {
        Problem::Said(why) => Error::said(format!("{name} couldn't {couldnt}: {why}")),
        Problem::NoAnswer => {
            Error::said(format!("{name} didn't answer. Look whether it's still loading, and try again."))
        }
    })
}

fn wait_for(
    live: &Path,
    pid: u32,
    kind: &Kind,
    id: &str,
    wants: Value,
    wait: Duration,
) -> Result<std::result::Result<(), Problem>> {
    let file = live.join(format!("{pid}.{}.json", kind.file));
    let mut asks = Map::from_iter([("id".to_string(), Value::from(id))]);
    asks.insert(kind.wants.into(), wants);
    write_whole(&file, &serde_json::to_vec_pretty(&json!(asks))?)?;
    let end = Instant::now() + wait;
    let answer = loop {
        if let Some(answer) = told::now(live, pid).and_then(|said| answer_to(kind, id, &said)) {
            break answer;
        }
        if Instant::now() >= end {
            break Err(Problem::NoAnswer);
        }
        thread::sleep(LOOK_EVERY);
    };
    // The app deletes it when it reads it. If it didn't, it mustn't do it later on, when you don't expect it.
    let _ = fs::remove_file(file);
    Ok(answer)
}

/// How it went, once the app says so. An answer to something you asked before doesn't count.
fn answer_to(kind: &Kind, id: &str, said: &Map<String, Value>) -> Option<std::result::Result<(), Problem>> {
    let went = said.get(kind.answer)?;
    if went.get("id")?.as_str()? != id {
        return None;
    }
    let why = went.get("problem").and_then(Value::as_str).unwrap_or_default();
    let why: String = why.split_whitespace().collect::<Vec<_>>().join(" ").chars().take(LONGEST).collect();
    Some(if why.is_empty() { Ok(()) } else { Err(Problem::Said(why)) })
}

#[cfg(test)]
mod tests {
    use super::*;

    const PID: u32 = 42;

    /// A made-up app that waits to be asked, and then answers with this. Gives what it was asked.
    fn app(
        live: &Path,
        kind: &Kind,
        answers: impl FnOnce(&Value) -> Value + Send + 'static,
    ) -> thread::JoinHandle<Value> {
        let (file, own) = (live.join(format!("42.{}.json", kind.file)), live.join("42.json"));
        let answer = kind.answer;
        thread::spawn(move || {
            let end = Instant::now() + Duration::from_secs(5);
            while !file.exists() && Instant::now() < end {
                thread::sleep(Duration::from_millis(5));
            }
            let asked: Value = serde_json::from_slice(&fs::read(&file).unwrap()).unwrap();
            fs::remove_file(file).unwrap();
            let went = answers(&asked["id"]);
            write_whole(&own, json!({ "level": "Town", answer: went }).to_string().as_bytes()).unwrap();
            asked
        })
    }

    #[test]
    fn the_app_gets_what_you_want_and_says_that_it_did_it() {
        let place = json!({ "goThere": "go 1 2 3", "position": { "x": 1, "y": 2, "z": 3 } });
        for (kind, wants, asks) in [
            (GO, place.clone(), json!({ "id": "7", "place": place })),
            (RUN, "day 14:30".into(), json!({ "id": "7", "command": "day 14:30" })),
        ] {
            let live = tempfile::tempdir().unwrap();
            let app = app(live.path(), &kind, |id| json!({ "id": id }));
            assert_eq!(wait_for(live.path(), PID, &kind, "7", wants, ANSWERS_IN).unwrap(), Ok(()));
            assert_eq!(app.join().unwrap(), asks);
        }
    }

    #[test]
    fn the_app_can_say_why_not() {
        let live = tempfile::tempdir().unwrap();
        let app = app(live.path(), &RUN, |id| json!({ "id": id, "problem": " You're in the\nmain menu. " }));
        let answer = wait_for(live.path(), PID, &RUN, "7", "day".into(), ANSWERS_IN).unwrap();
        assert_eq!(answer, Err(Problem::Said("You're in the main menu.".into())));
        app.join().unwrap();
    }

    #[test]
    fn an_app_that_doesnt_answer_isnt_asked_any_more() {
        let live = tempfile::tempdir().unwrap();
        // What it said the last time, and about something else you asked.
        fs::write(live.path().join("42.json"), r#"{ "ran": { "id": "6" }, "went": { "id": "7" } }"#).unwrap();
        let answer = wait_for(live.path(), PID, &RUN, "7", "day".into(), Duration::from_millis(150)).unwrap();
        assert_eq!(answer, Err(Problem::NoAnswer));
        assert!(!live.path().join("42.run.json").exists());
    }
}
