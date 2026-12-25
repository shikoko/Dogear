//! `dogear-hear.exe`, which Dogear starts in the folder with the speech model when you talk to the note box. What you say
//! stays in memory, and is gone once it's written down.

mod ear;
mod pen;

use std::io;
use std::sync::mpsc::{self, Receiver, RecvTimeoutError};
use std::thread;
use std::time::Duration;

use dogear_hear::{Ask, Told, receive, send};
use ear::{Ear, LONGEST};
use pen::Pen;

/// How often it says how loud you are.
const LOOK_EVERY: Duration = Duration::from_millis(50);
/// It closes by itself when it wasn't needed for this long, which gives its memory back.
const UNUSED: Duration = Duration::from_secs(120);

fn main() {
    let (asks, asked) = mpsc::channel();
    thread::spawn(move || {
        for ask in receive::<Ask>(io::stdin().lock()) {
            if asks.send(ask).is_err() {
                return;
            }
        }
        // Dogear closed, and `work` ends once there's nothing more asked.
    });
    let mut model = Model::default();
    work(&asked, &mut model);
    // Closing while the model is still being loaded crashes in the library.
    if model.coming.is_some() {
        let _ = model.get();
    }
}

/// The model takes most of a gigabyte, so it's loaded when you first talk, and meanwhile you're heard already.
#[derive(Default)]
struct Model {
    coming: Option<Receiver<Result<Pen, String>>>,
    here: Option<Pen>,
}

impl Model {
    fn load(&mut self) {
        if self.here.is_none() && self.coming.is_none() {
            let (loaded, coming) = mpsc::channel();
            thread::spawn(move || loaded.send(Pen::load()));
            self.coming = Some(coming);
        }
    }

    /// Waits until it's loaded. If that failed, the next talk tries again.
    fn get(&mut self) -> Result<&Pen, String> {
        let couldnt = || String::from("Speech couldn't be started. Try again.");
        if let Some(coming) = self.coming.take() {
            self.here = Some(coming.recv().map_err(|_| couldnt())??);
        }
        self.here.as_ref().ok_or_else(couldnt)
    }
}

/// What's going on while you talk.
struct Talk {
    number: u64,
    names: Vec<String>,
    ear: Ear,
}

fn work(asked: &Receiver<Ask>, model: &mut Model) {
    let mut talk: Option<Talk> = None;
    loop {
        match asked.recv_timeout(if talk.is_some() { LOOK_EVERY } else { UNUSED }) {
            Ok(Ask::Listen { number, names }) => {
                talk = None;
                match Ear::new() {
                    Ok(ear) => {
                        model.load();
                        tell(&Told::Listening { number, microphone: ear.microphone.clone() });
                        talk = Some(Talk { number, names, ear });
                    }
                    Err(problem) => tell(&Told::Problem { number, problem }),
                }
            }
            Ok(Ask::Write) => write(talk.take(), model),
            Ok(Ask::Forget) => talk = None,
            Err(RecvTimeoutError::Timeout) => {
                let Some(now) = &mut talk else { return };
                if let Some(loud) = now.ear.loud() {
                    tell(&Told::Loud { number: now.number, loud });
                }
                if let Some(problem) = now.ear.problem() {
                    tell(&Told::Problem { number: now.number, problem });
                    talk = None;
                } else if now.ear.seconds() >= LONGEST {
                    write(talk.take(), model);
                }
            }
            Err(RecvTimeoutError::Disconnected) => return,
        }
    }
}

fn write(talk: Option<Talk>, model: &mut Model) {
    let Some(Talk { number, names, ear }) = talk else { return };
    let heard = ear.close();
    tell(&Told::Writing { number });
    tell(&match model.get() {
        Ok(pen) => Told::Said { number, text: pen.write(&heard, &names) },
        Err(problem) => Told::Problem { number, problem },
    });
}

/// If Dogear isn't there to hear it, there's nothing more asked either, and it closes.
fn tell(what: &Told) {
    let _ = send(&mut io::stdout().lock(), what);
}
