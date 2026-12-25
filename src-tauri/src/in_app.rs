//! Runs a command of a test plan in the app you're testing, when you press its number in the small box or click
//! it in the notebook. The app says in its live file which commands it runs (told.rs), and Dogear only asks it for those
//! (ask.rs). Any other is copied, and you paste it in the app's own console.
//!
//! A command for a terminal is something else: Dogear runs that by itself (run_now.rs).

use tauri::{AppHandle, State};

use crate::ask::{self, RUN};
use crate::error::{Error, Result};
use crate::note_box;
use crate::run_line::hidden;
use crate::state::Dogear;

/// The command is the one that was on the screen when you pressed it.
#[tauri::command(async)]
pub fn run_in_app(app: AppHandle, dogear: State<'_, Dogear>, project: String, command: String) -> Result<()> {
    let command = command.trim();
    if let Some(it) = hidden(command) {
        let words =
            format!("This command has a character that can't be seen (U+{:04X}), so it isn't run.", u32::from(it));
        return Err(Error::said(words));
    }
    let settings = dogear.settings();
    let name = settings.name_of(&project);
    let Some((live, pid)) = ask::first(&settings, &project, |app| app.runs(command))? else {
        return Err(Error::said(format!("{name} doesn't run this command by itself. Copy it, and paste it there.")));
    };
    // First, as it may do a part of it and then say that it couldn't.
    note_box::went_on(&app);
    ask::ask(&live, pid, &RUN, command.into(), name, &format!("run \"{command}\""))
}
