//! Speaking a note. `dogear-hear.exe` (hear/) listens and writes down what you say. This starts it, asks it, and passes on
//! what it tells to the note box.

use std::io::BufReader;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::thread;

use dogear_hear::{Ask, Told, receive, send};
use tauri::{AppHandle, Emitter, Manager};

use crate::error::{Error, Result};
use crate::settings::Settings;
use crate::speech_model;
use crate::state::Dogear;
use crate::turns::lock;
use crate::windows;

/// Sent to the note box with what the listening program tells.
const TALK: &str = "talk";
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Default)]
pub struct Speech {
    listener: Mutex<Option<Listener>>,
    /// The microphone that was used last.
    pub microphone: Mutex<String>,
}

/// The program that listens, while it runs. It ends by itself when it isn't needed for a while.
struct Listener {
    child: Child,
    to: ChildStdin,
    /// The talk that has no words yet.
    open: Arc<Mutex<Option<u64>>>,
}

impl Listener {
    fn running(&mut self) -> bool {
        matches!(self.child.try_wait(), Ok(None))
    }
}

fn program() -> Result<PathBuf> {
    Ok(std::env::current_exe()?.with_file_name("dogear-hear.exe"))
}

/// False for a Dogear that was built without the program that listens.
pub fn can_speak() -> bool {
    program().is_ok_and(|program| program.is_file())
}

/// It's turned on: the model is there, and what runs it.
pub fn is_on(root: &Path) -> bool {
    speech_model::folder(root).is_some() && can_speak()
}

/// The words the model is told, as it can't know them: yours, and what your projects are called.
fn names(settings: &Settings) -> Vec<String> {
    let projects = settings.apps.iter().map(|app| settings.name_of(&app.project).to_string());
    let mut names: Vec<String> = Vec::new();
    for name in settings.spoken_names.iter().cloned().chain(projects) {
        if !names.contains(&name) {
            names.push(name);
        }
    }
    names
}

impl Speech {
    /// Starts the program before you talk, so that no word is lost. It takes little until then, as it only loads the
    /// model once you do.
    pub fn get_ready(&self, app: &AppHandle) {
        let mut listener = lock(&self.listener);
        if is_on(app.state::<Dogear>().store.root()) && !listener.as_mut().is_some_and(Listener::running) {
            *listener = start(app).ok();
        }
    }

    pub fn listen(&self, app: &AppHandle, number: u64) -> Result<()> {
        self.get_ready(app);
        let ask = Ask::Listen { number, names: names(&app.state::<Dogear>().settings()) };
        self.ask(&ask, Some(number))
    }

    pub fn write(&self) -> Result<()> {
        self.ask(&Ask::Write, None)
    }

    pub fn forget(&self) {
        // If it isn't running, there's nothing to forget.
        let _ = self.ask(&Ask::Forget, None);
    }

    fn ask(&self, ask: &Ask, number: Option<u64>) -> Result<()> {
        let mut listener = lock(&self.listener);
        let couldnt = || Error::said("The program that listens didn't start. Try again.");
        let listener = listener.as_mut().ok_or_else(couldnt)?;
        if *ask != Ask::Write {
            *lock(&listener.open) = number;
        }
        send(&mut listener.to, ask).map_err(|_| couldnt())
    }

    /// Ends the program at once, as its file and the model's are about to be replaced or deleted.
    pub fn stop(&self) {
        if let Some(mut listener) = lock(&self.listener).take() {
            lock(&listener.open).take();
            let _ = listener.child.kill();
            let _ = listener.child.wait();
        }
    }
}

fn start(app: &AppHandle) -> Result<Listener> {
    let model = speech_model::folder(app.state::<Dogear>().store.root());
    let mut child = Command::new(program()?)
        .current_dir(model.ok_or_else(|| Error::said("Speaking isn't turned on."))?)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .creation_flags(CREATE_NO_WINDOW)
        .spawn()?;
    let (Some(to), Some(from)) = (child.stdin.take(), child.stdout.take()) else {
        return Err(Error::said("The program that listens didn't start."));
    };
    let open = Arc::new(Mutex::new(None));
    let (app, waiting) = (app.clone(), open.clone());
    thread::spawn(move || {
        for told in receive::<Told>(BufReader::new(from)) {
            match &told {
                Told::Listening { microphone, .. } => {
                    *lock(&app.state::<Dogear>().speech.microphone) = microphone.clone();
                }
                Told::Said { number, .. } | Told::Problem { number, .. } => {
                    lock(&waiting).take_if(|open| *open == *number);
                }
                _ => {}
            }
            let _ = app.emit_to(windows::NOTE, TALK, told);
        }
        // It ended. If you were talking, you're told, and the note box goes on.
        if let Some(number) = lock(&waiting).take() {
            let problem = "The program that listens stopped. Try again.".into();
            let _ = app.emit_to(windows::NOTE, TALK, Told::Problem { number, problem });
        }
    });
    Ok(Listener { child, to, open })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_model_is_told_your_names_and_your_projects() {
        let mut settings = Settings { spoken_names: vec!["Biscuit".into(), "Paint".into()], ..Settings::default() };
        settings.add("editor.exe", "Editor").unwrap();
        settings.add("paint.exe", "Paint").unwrap();
        settings.names.insert("Editor".into(), "Lantern Town".into());
        assert_eq!(names(&settings), ["Biscuit", "Paint", "Lantern Town"]);
    }
}
