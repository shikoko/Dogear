//! Runs a command from a test plan, as a terminal would: in a folder, with everything it prints kept in a file. It shows
//! no window. Only run_page.rs starts one, when you press the button.

use std::fs::File;
use std::io::Read;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

use process_wrap::std::{ChildWrapper, CommandWrap, CreationFlags, JobObject};

use crate::error::{Error, Result};
use crate::printed::{Line, Printed, Whole};
use crate::turns::lock;

const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const LOOK_EVERY: Duration = Duration::from_millis(100);
/// How long the last words of a command that ended can take to arrive. A program it left running can hold on to them for
/// as long as it likes.
const LAST_WORDS: Duration = Duration::from_secs(1);

/// What it printed so far. None once it ended.
pub struct Output {
    printed: Mutex<Option<Printed>>,
    /// When it last printed something.
    heard: Mutex<Instant>,
}

impl Output {
    /// How many lines, the last ones, and for how long it has been silent.
    pub fn so_far(&self) -> (usize, Vec<Line>, Duration) {
        let silent = lock(&self.heard).elapsed();
        lock(&self.printed).as_ref().map_or((0, Vec::new(), silent), |it| (it.count(), it.last(), silent))
    }
}

/// A command that's running.
pub struct Running {
    child: Box<dyn ChildWrapper>,
    reader: JoinHandle<()>,
    output: Arc<Output>,
}

/// How it ended.
#[derive(Debug, PartialEq, Eq)]
pub struct Ended {
    /// None if it was stopped.
    pub code: Option<i32>,
    pub whole: Whole,
}

/// Windows' own terminal. An agent writes `&&`, which the PowerShell that every PC has doesn't know.
fn terminal() -> PathBuf {
    let windows = std::env::var_os("SystemRoot").map_or_else(|| PathBuf::from("C:\\Windows"), PathBuf::from);
    windows.join("System32").join("cmd.exe")
}

/// Starts it. What it prints goes into `file`.
pub fn start(command: &str, folder: &Path, file: File) -> Result<Running> {
    let (mut reader, writer) = std::io::pipe()?;
    let errors = writer.try_clone()?;
    let mut wrapped = CommandWrap::with_new(terminal(), |it| {
        // Everything between the first and the last quote is the command, whatever quotes it has in it. 65001 is UTF-8.
        it.raw_arg(format!("/d /s /c \"chcp 65001>nul & {command}\""))
            .current_dir(folder)
            // Nobody can type an answer, so git says that it needs one instead of waiting.
            .env("GIT_TERMINAL_PROMPT", "0")
            .stdin(Stdio::null())
            .stdout(writer)
            .stderr(errors);
    });
    // Everything it starts is in one job, so that Stop reaches all of it.
    wrapped.wrap(CreationFlags(CREATE_NO_WINDOW)).wrap(JobObject);
    let child = wrapped.spawn().map_err(|problem| Error::said(format!("It couldn't be started: {problem}")))?;
    // It has the ends that are written to, or reading would never end.
    drop(wrapped);
    let output = Arc::new(Output { printed: Mutex::new(Some(Printed::new(file))), heard: Mutex::new(Instant::now()) });
    let to = output.clone();
    let reader = thread::spawn(move || {
        let mut bytes = vec![0; 32 * 1024];
        // Goes on after the command ended, for a program it left running that still prints: that one would stop otherwise.
        while let Ok(read) = reader.read(&mut bytes)
            && read > 0
        {
            *lock(&to.heard) = Instant::now();
            if let Some(printed) = lock(&to.printed).as_mut() {
                // With a full disk the command still runs, and only what it prints is lost.
                let _ = printed.take(&bytes[..read]);
            }
        }
    });
    Ok(Running { child, reader, output })
}

impl Running {
    pub fn output(&self) -> Arc<Output> {
        self.output.clone()
    }

    /// Waits until it ends, or stops it when asked to. `meanwhile` is called several times a second.
    pub fn wait(mut self, stop: &AtomicBool, mut meanwhile: impl FnMut()) -> Result<Ended> {
        let code = loop {
            if stop.load(Ordering::Acquire) {
                self.child.start_kill()?;
                break None;
            }
            // Only the command itself: a program that it left running, as a game, isn't waited for.
            if let Some(status) = self.child.inner_mut().try_wait()? {
                break Some(status.code().unwrap_or_default());
            }
            meanwhile();
            thread::sleep(LOOK_EVERY);
        };
        let ended = Instant::now();
        while !self.reader.is_finished() && ended.elapsed() < LAST_WORDS {
            thread::sleep(Duration::from_millis(10));
        }
        // How it ended matters more than what it printed, if a full disk couldn't take that.
        let printed = lock(&self.output.printed).take();
        let whole = printed.and_then(|printed| printed.finish().ok()).unwrap_or_default();
        Ok(Ended { code, whole })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Runs it to its end, in a folder of its own, and gives how it ended and what it printed.
    fn run(command: &str) -> (Option<i32>, String) {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("1.txt");
        let running = start(command, folder.path(), File::create(&path).unwrap()).unwrap();
        let ended = running.wait(&AtomicBool::new(false), || ()).unwrap();
        (ended.code, std::fs::read_to_string(path).unwrap())
    }

    #[test]
    fn it_says_how_it_ended_and_what_it_printed() {
        assert_eq!(run("echo one&& echo two 1>&2"), (Some(0), "one\ntwo\n".into()));
        assert_eq!(run("echo no&& exit 3"), (Some(3), "no\n".into()));
        assert_eq!(run("echo \"a b\" \"c\""), (Some(0), "\"a b\" \"c\"\n".into()));
        let (code, printed) = run("there-is-no-such-program");
        assert!(code != Some(0) && printed.contains("there-is-no-such-program"), "{code:?} {printed}");
    }

    #[test]
    fn it_runs_in_the_folder_and_nothing_waits_for_an_answer() {
        let folder = tempfile::tempdir().unwrap();
        let here = folder.path().join("Lantern Town");
        std::fs::create_dir(&here).unwrap();
        std::fs::write(here.join("say.bat"), "@echo it rains\r\n@set /p answer=Go on?\r\n@exit /b 5\r\n").unwrap();
        let path = folder.path().join("1.txt");
        let running = start("say.bat", &here, File::create(&path).unwrap()).unwrap();
        let ended = running.wait(&AtomicBool::new(false), || ()).unwrap();
        assert_eq!(ended.code, Some(5));
        assert!(std::fs::read_to_string(path).unwrap().starts_with("it rains\n"));
    }

    #[test]
    fn stop_reaches_everything_it_started() {
        let folder = tempfile::tempdir().unwrap();
        std::fs::write(folder.path().join("in.bat"), "@echo inside\r\n@ping -n 60 127.0.0.1 >nul\r\n@echo late\r\n")
            .unwrap();
        let path = folder.path().join("1.txt");
        let running = start("cmd /c in.bat & echo after", folder.path(), File::create(&path).unwrap()).unwrap();
        let (output, stop, started) = (running.output(), AtomicBool::new(false), Instant::now());
        let ended = running
            .wait(&stop, || {
                let (_, last, _) = output.so_far();
                stop.store(last.iter().any(|line| line.text == "inside"), Ordering::Release);
            })
            .unwrap();
        assert_eq!((ended.code, ended.whole.lines), (None, 1));
        assert!(started.elapsed() < Duration::from_secs(30));
        assert_eq!(std::fs::read_to_string(path).unwrap(), "inside\n");
        assert_eq!(output.so_far().0, 0);
    }

    #[test]
    fn a_program_it_leaves_running_isnt_waited_for() {
        let started = Instant::now();
        let (code, printed) = run("echo started& start /b ping -n 20 127.0.0.1");
        assert_eq!(code, Some(0));
        assert!(printed.starts_with("started\n") && started.elapsed() < Duration::from_secs(15), "{printed}");
    }
}
