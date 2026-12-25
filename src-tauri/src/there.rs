//! Take me there: asks an app to put you back where you made a note, or where a step of a test plan is tested. The app
//! says in its live file that it can, Dogear writes the place beside that file, and the app says in its live file how it
//! went. `docs/telling-dogear.md` describes it.
//!
//! It only happens when you press the button. An AI can't ask for it, and there's no MCP tool for it.

use std::fs;
use std::path::Path;
use std::thread;
use std::time::{Duration, Instant};

use chrono::Local;
use serde_json::{Map, Value, json};
use tauri::{AppHandle, State};

use crate::error::{Error, Result};
use crate::state::Dogear;
use crate::store::write_whole;
use crate::{note_box, running, target, told};

/// An app writes its live file twice a second. This leaves time for a slow moment.
const ANSWERS_IN: Duration = Duration::from_secs(5);
const LOOK_EVERY: Duration = Duration::from_millis(100);
/// The most of the app's own words that are shown.
const LONGEST: usize = 200;

/// What went wrong, without the app's name.
#[derive(Debug, PartialEq, Eq)]
enum Problem {
    /// It has a reason of its own.
    Said(String),
    NoAnswer,
}

#[tauri::command(async)]
pub fn take_me_there(app: AppHandle, dogear: State<'_, Dogear>, project: String, id: String) -> Result<()> {
    let note = dogear.store.one(&project, &id)?.note;
    if note.place.is_empty() {
        return Err(Error::said("This note doesn't say where you made it."));
    }
    go(&app, &dogear, &project, &note.place, &note.window)
}

/// To where a command of a test plan's step goes: the one that was on the screen when you pressed the button.
#[tauri::command(async)]
pub fn take_me_to(app: AppHandle, dogear: State<'_, Dogear>, project: String, command: String) -> Result<()> {
    let place = place_of(&command).ok_or_else(|| Error::said("This command doesn't say where to go."))?;
    go(&app, &dogear, &project, &place, &usual_window(&dogear, &project))
}

/// The title of the window that you test a project in: the one that's recorded, or else the one of your newest note. An
/// app can have a bigger one, as Unreal's editor does while a game runs in it.
fn usual_window(dogear: &Dogear, project: &str) -> String {
    let settings = dogear.settings();
    let recorded = dogear.recording().window.filter(|window| settings.project(&window.exe) == Some(project));
    let noted = || dogear.store.list().into_iter().find(|it| it.project == project && !it.note.window.is_empty());
    recorded.map(|window| window.title).or_else(|| noted().map(|it| it.note.window)).unwrap_or_default()
}

/// A command as the place of a note that has nothing else. It's all on one line, and starts with "go ".
fn place_of(command: &str) -> Option<Map<String, Value>> {
    let command = command.trim();
    let goes = command.starts_with("go ") && !command.contains(char::is_control);
    goes.then(|| Map::from_iter([("goThere".into(), command.into())]))
}

/// Has the project's app go to this place, and puts its window in front: the one with this title, or else its largest.
fn go(app: &AppHandle, dogear: &Dogear, project: &str, place: &Map<String, Value>, window: &str) -> Result<()> {
    let settings = dogear.settings();
    let name = settings.name_of(project);
    let live = told::live_folder().ok_or_else(|| Error::said("Your own folder couldn't be found."))?;
    let mut apps = running::said_in(&live, &settings, target::program);
    apps.retain(|(_, app)| app.project == project);
    if apps.is_empty() {
        return Err(Error::said(format!("{name} isn't running, or doesn't tell Dogear where you are. Open it first.")));
    }
    let Some((pid, _)) = apps.into_iter().find(|(_, app)| app.takes_you_there) else {
        return Err(Error::said(format!("{name} can't take you there by itself yet.")));
    };
    let asked = Local::now().timestamp_millis().to_string();
    ask(&live, pid, &asked, place, ANSWERS_IN)?.map_err(|problem| match problem {
        Problem::Said(why) => Error::said(format!("{name} couldn't take you there: {why}")),
        Problem::NoAnswer => {
            Error::said(format!("{name} didn't answer. Look whether it's still loading, and try again."))
        }
    })?;
    if let Some(window) = target::window_of(pid, window) {
        target::bring_up(window);
    }
    note_box::leave_step(app);
    Ok(())
}

/// Asks the app with this process id, and waits until it has done it.
fn ask(
    live: &Path,
    pid: u32,
    id: &str,
    place: &Map<String, Value>,
    wait: Duration,
) -> Result<std::result::Result<(), Problem>> {
    let file = live.join(format!("{pid}.go.json"));
    write_whole(&file, &serde_json::to_vec_pretty(&json!({ "id": id, "place": place }))?)?;
    let end = Instant::now() + wait;
    let answer = loop {
        if let Some(answer) = told::now(live, pid).and_then(|said| answer_to(id, &said)) {
            break answer;
        }
        if Instant::now() >= end {
            break Err(Problem::NoAnswer);
        }
        thread::sleep(LOOK_EVERY);
    };
    // The app deletes it when it reads it. If it didn't, it mustn't move you later on, when you don't expect it.
    let _ = fs::remove_file(file);
    Ok(answer)
}

/// How it went, once the app says so. An answer to something you asked before doesn't count.
fn answer_to(id: &str, said: &Map<String, Value>) -> Option<std::result::Result<(), Problem>> {
    let went = said.get(told::WENT)?;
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

    fn place() -> Map<String, Value> {
        serde_json::from_str(r#"{ "goThere": "go 1 2 3", "position": { "x": 1, "y": 2, "z": 3 } }"#).unwrap()
    }

    /// A made-up app that waits to be asked, and then answers with this. Gives what it was asked.
    fn app(live: &Path, answers: impl FnOnce(&Value) -> Value + Send + 'static) -> thread::JoinHandle<Value> {
        let (file, own) = (live.join("42.go.json"), live.join("42.json"));
        thread::spawn(move || {
            let end = Instant::now() + Duration::from_secs(5);
            while !file.exists() && Instant::now() < end {
                thread::sleep(Duration::from_millis(5));
            }
            let asked: Value = serde_json::from_slice(&fs::read(&file).unwrap()).unwrap();
            fs::remove_file(file).unwrap();
            let went = answers(&asked["id"]);
            write_whole(&own, json!({ "takesYouThere": true, "went": went }).to_string().as_bytes()).unwrap();
            asked
        })
    }

    #[test]
    fn the_app_gets_the_place_and_says_that_it_did_it() {
        let live = tempfile::tempdir().unwrap();
        let app = app(live.path(), |id| json!({ "id": id }));
        assert_eq!(ask(live.path(), PID, "7", &place(), ANSWERS_IN).unwrap(), Ok(()));
        assert_eq!(app.join().unwrap(), json!({ "id": "7", "place": place() }));
    }

    #[test]
    fn the_app_can_say_why_not() {
        let live = tempfile::tempdir().unwrap();
        let app = app(live.path(), |id| json!({ "id": id, "problem": " You're in the\nmain menu. " }));
        let answer = ask(live.path(), PID, "7", &place(), ANSWERS_IN).unwrap();
        assert_eq!(answer, Err(Problem::Said("You're in the main menu.".into())));
        app.join().unwrap();
    }

    #[test]
    fn a_steps_command_is_a_place_without_anything_else() {
        let place = place_of(" go -7939.4 -81767.2 6011.1 -124.9 -22.0 ").unwrap();
        assert_eq!(Value::from(place), json!({ "goThere": "go -7939.4 -81767.2 6011.1 -124.9 -22.0" }));
        for other in ["", "go", "gone 1 2 3", "weather rain", "go 1 2 3\nquit"] {
            assert_eq!(place_of(other), None, "{other}");
        }
    }

    #[test]
    fn an_app_that_doesnt_answer_isnt_asked_any_more() {
        let live = tempfile::tempdir().unwrap();
        // What it said the last time.
        fs::write(live.path().join("42.json"), r#"{ "went": { "id": "6" } }"#).unwrap();
        let answer = ask(live.path(), PID, "7", &place(), Duration::from_millis(150)).unwrap();
        assert_eq!(answer, Err(Problem::NoAnswer));
        assert!(!live.path().join("42.go.json").exists());
    }
}
