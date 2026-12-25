//! Go there: asks an app to put you back where you made a note, or where a step of a test plan is tested. The app
//! says in its live file that it can, and Dogear asks it for the place (ask.rs).

use serde_json::{Map, Value};
use tauri::{AppHandle, State};

use crate::ask::{self, GO};
use crate::error::{Error, Result};
use crate::state::Dogear;
use crate::{note_box, target};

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
    let Some((live, pid)) = ask::first(&settings, project, |app| app.takes_you_there)? else {
        return Err(Error::said(format!("{name} can't take you there by itself yet.")));
    };
    ask::ask(&live, pid, &GO, place.clone().into(), name, "take you there")?;
    if let Some(window) = target::window_of(pid, window) {
        target::bring_up(window);
    }
    note_box::leave_step(app);
    Ok(())
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn a_steps_command_is_a_place_without_anything_else() {
        let place = place_of(" go -7939.4 -81767.2 6011.1 -124.9 -22.0 ").unwrap();
        assert_eq!(Value::from(place), json!({ "goThere": "go -7939.4 -81767.2 6011.1 -124.9 -22.0" }));
        for other in ["", "go", "gone 1 2 3", "weather rain", "go 1 2 3\nquit"] {
            assert_eq!(place_of(other), None, "{other}");
        }
    }
}
