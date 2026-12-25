//! One change to the notes at a time, and one to the answers to the test plans. Dogear and the server
//! Claude talks to (mcp.rs) are two programs, so holding a lock in memory isn't enough.

use std::fs::{File, OpenOptions, TryLockError};
use std::path::Path;
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::thread;
use std::time::{Duration, Instant};

/// Both files are beside the projects' folders, so they're never taken for a note.
pub const NOTES: &str = ".lock";
pub const ANSWERS: &str = ".lock-plans";

/// A program that hangs must never keep you from saving a note, so after this it goes on anyway.
const WAIT: Duration = Duration::from_secs(2);
const LOOK_EVERY: Duration = Duration::from_millis(15);

/// Held until it's dropped. Windows also lets go of the file when the program ends, however it ends.
pub struct Turn<'a> {
    _here: MutexGuard<'a, ()>,
    _everywhere: Option<File>,
}

/// A lock that a panic elsewhere doesn't take the app down with.
pub fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

pub fn wait<'a>(root: &Path, what: &str, here: &'a Mutex<()>) -> Turn<'a> {
    Turn { _here: lock(here), _everywhere: file(&root.join(what), WAIT) }
}

/// None if the file can't be made or locked: then it's as if there were only this program.
fn file(path: &Path, wait: Duration) -> Option<File> {
    let file = OpenOptions::new().create(true).truncate(false).write(true).open(path).ok()?;
    let begun = Instant::now();
    loop {
        match file.try_lock() {
            Ok(()) => return Some(file),
            Err(TryLockError::WouldBlock) if begun.elapsed() < wait => thread::sleep(LOOK_EVERY),
            Err(_) => return None,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_one_has_a_turn_and_the_next_waits_for_it() {
        let folder = tempfile::tempdir().unwrap();
        let (notes, answers) = (folder.path().join(NOTES), folder.path().join(ANSWERS));
        let first = file(&notes, WAIT).unwrap();
        assert!(file(&notes, Duration::ZERO).is_none() && file(&answers, Duration::ZERO).is_some());
        let second = thread::spawn(move || file(&notes, WAIT).is_some());
        thread::sleep(Duration::from_millis(60));
        drop(first);
        assert!(second.join().unwrap());
    }

    #[test]
    fn a_folder_that_isnt_there_stops_nothing() {
        let here = Mutex::new(());
        let turn = wait(Path::new("Z:/nowhere/at/all"), NOTES, &here);
        assert!(turn._everywhere.is_none());
    }
}
