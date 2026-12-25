//! Go there: asks an app to put you back where you made a note, or at a place that a step of a test plan has. The app says
//! in its live file that it can, and Dogear asks it for the place (ask.rs). A place with a name is a command like any
//! other, so for that one the app has to say that it runs those.

use std::path::PathBuf;

use serde_json::{Value, json};
use tauri::{AppHandle, State};

use crate::ask::{self, GO, Kind, RUN};
use crate::error::{Error, Result};
use crate::run_line::hidden;
use crate::state::Dogear;
use crate::turns::lock;
use crate::{note_box, target};

/// What to ask, and the app that can do it. None if the ones that are running can't.
struct Ask {
    app: Option<(PathBuf, u32)>,
    kind: Kind,
    wants: Value,
}

/// With `stays`, the step in the small box has more to do, so the box doesn't close.
#[tauri::command(async)]
pub fn take_me_there(
    app: AppHandle,
    dogear: State<'_, Dogear>,
    project: String,
    id: String,
    stays: bool,
) -> Result<()> {
    let note = dogear.store.one(&project, &id)?.note;
    if note.place.is_empty() {
        return Err(Error::said("This note doesn't say where you made it."));
    }
    let can = ask::first(&dogear.settings(), &project, |app| app.takes_you_there)?;
    let ask = Ask { app: can, kind: GO, wants: note.place.into() };
    go(&app, &dogear, &project, ask, &note.window, stays)
}

/// To a place that a step has: the one that was on the screen when you pressed its button.
#[tauri::command(async)]
pub fn take_me_to(
    app: AppHandle,
    dogear: State<'_, Dogear>,
    project: String,
    command: String,
    stays: bool,
) -> Result<()> {
    let command = command.trim();
    if hidden(command).is_some() || !command.contains(' ') {
        return Err(Error::said("This step doesn't say where to go."));
    }
    let settings = dogear.settings();
    let by_numbers =
        if has_numbers(command) { ask::first(&settings, &project, |app| app.takes_you_there)? } else { None };
    let ask = if by_numbers.is_some() {
        Ask { app: by_numbers, kind: GO, wants: json!({ "goThere": command }) }
    } else {
        let runs = ask::first(&settings, &project, |app| app.runs(command))?;
        Ask { app: runs, kind: RUN, wants: command.into() }
    };
    go(&app, &dogear, &project, ask, &usual_window(&dogear, &project), stays)
}

/// "go 120 40 8" has only numbers, and "go baker" a name. lib/there.ts says the same.
fn has_numbers(command: &str) -> bool {
    let number = |word: &str| !word.contains(char::is_alphabetic) && word.parse::<f64>().is_ok();
    command.split_whitespace().skip(1).all(number)
}

/// The title of the window that you test a project in: the one that's recorded, or else the one of your newest note. An
/// app can have a bigger one, as Unreal's editor does while a game runs in it.
fn usual_window(dogear: &Dogear, project: &str) -> String {
    let settings = dogear.settings();
    let recorded = dogear.recording().window.filter(|window| settings.project(&window.exe) == Some(project));
    let noted = || dogear.store.list().into_iter().find(|it| it.project == project && !it.note.window.is_empty());
    recorded.map(|window| window.title).or_else(|| noted().map(|it| it.note.window)).unwrap_or_default()
}

/// Has the app take you there, and puts its window in front: the one with this title, or else its largest.
fn go(app: &AppHandle, dogear: &Dogear, project: &str, ask: Ask, window: &str, stays: bool) -> Result<()> {
    let settings = dogear.settings();
    let name = settings.name_of(project);
    let Some((live, pid)) = ask.app else {
        return Err(Error::said(format!("{name} can't take you there by itself yet.")));
    };
    if stays {
        // First, as it may do a part of it and then say that it couldn't.
        note_box::went_on(app);
    }
    ask::ask(&live, pid, &ask.kind, ask.wants, name, "take you there")?;
    let under = lock(&dogear.pending).as_ref().map(|pending| pending.target.pid);
    // The small box is over the app already, and keeps the keyboard for what's next.
    if !(stays && under == Some(pid))
        && let Some(window) = target::window_of(pid, window)
    {
        target::bring_up(window);
    }
    if !stays {
        note_box::leave_step(app);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_place_has_numbers_or_a_name() {
        for command in ["go -7939.4 -81767.2 6011.1 -124.9 -22.0", "go 1", "teleport +.5  2."] {
            assert!(has_numbers(command), "{command}");
        }
        for command in ["go baker", "go 1 2 well", "go 1, 2", "go inf", "go 1e5"] {
            assert!(!has_numbers(command), "{command}");
        }
    }
}
