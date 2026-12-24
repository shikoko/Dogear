//! What the notebook does with the notes, and noticing when Claude changes one.

use std::thread;
use std::time::Duration;

use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_opener::OpenerExt;

use crate::error::{Error, Result};
use crate::note::Status;
use crate::state::{CHANGED, Dogear};
use crate::store::Listed;
use crate::windows;

const LOOK_EVERY: Duration = Duration::from_millis(1500);

/// How long a fixed note keeps its clip, in case Fixed is undone. The notebook offers that for
/// less long (UNDO_FOR in Checking.tsx).
const KEEP_CLIP: Duration = Duration::from_secs(60);

/// Tidies up after last time. Then, while the notebook is showing, tells it when a note changed: Claude edits the files.
pub fn watch(app: AppHandle) {
    thread::spawn(move || {
        app.state::<Dogear>().store.bin_clips_left_behind();
        let mut seen = None;
        loop {
            thread::sleep(LOOK_EVERY);
            if windows::notebook_showing(&app) {
                let stamp = Some(app.state::<Dogear>().store.stamp());
                if seen != stamp {
                    seen = stamp;
                    let _ = app.emit(CHANGED, ());
                }
            }
        }
    });
}

#[tauri::command(async)]
pub fn notes(dogear: State<'_, Dogear>) -> Vec<Listed> {
    dogear.store.list()
}

/// The note was copied for Claude.
#[tauri::command(async)]
pub fn given_to_claude(app: AppHandle, dogear: State<'_, Dogear>, project: String, id: String) -> Result<()> {
    dogear.store.change(&project, &id, |note| note.status = Status::Claude)?;
    changed(&app)
}

/// It's fixed. The clip goes to the Recycle Bin a minute later.
#[tauri::command(async)]
pub fn close_note(app: AppHandle, dogear: State<'_, Dogear>, project: String, id: String) -> Result<()> {
    dogear.store.change(&project, &id, |note| note.status = Status::Fixed)?;
    changed(&app)?;
    thread::spawn(move || {
        thread::sleep(KEEP_CLIP);
        // If it can't be, the clip stays and the note still shows it.
        let _ = app.state::<Dogear>().store.bin_clip_if_fixed(&project, &id);
        let _ = changed(&app);
    });
    Ok(())
}

/// Takes back Fixed or Still wrong.
#[tauri::command(async)]
pub fn check_again(app: AppHandle, dogear: State<'_, Dogear>, project: String, id: String) -> Result<()> {
    dogear.store.check_again(&project, &id)?;
    changed(&app)
}

#[tauri::command(async)]
pub fn send_back(app: AppHandle, dogear: State<'_, Dogear>, project: String, id: String, text: String) -> Result<()> {
    let text = text.trim();
    if text.is_empty() {
        return Err(Error::said("Type what's still wrong first."));
    }
    dogear.store.send_back(&project, &id, text)?;
    changed(&app)
}

#[tauri::command(async)]
pub fn delete_note(app: AppHandle, dogear: State<'_, Dogear>, project: String, id: String) -> Result<()> {
    dogear.store.bin(&project, &id)?;
    changed(&app)
}

#[tauri::command(async)]
pub fn open_note_folder(app: AppHandle, dogear: State<'_, Dogear>, project: String, id: String) -> Result<()> {
    let folder = dogear.store.folder(&project, &id)?;
    app.opener()
        .open_path(folder.to_string_lossy(), None::<&str>)
        .map_err(|problem| Error::said(format!("The folder couldn't be opened: {problem}")))
}

fn changed(app: &AppHandle) -> Result<()> {
    app.emit(CHANGED, ())?;
    Ok(())
}
