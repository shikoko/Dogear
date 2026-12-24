//! What an app tells Dogear about itself, if it does: where you are in it, its log, and the
//! folder it's made in. No app has to. One that wants to keeps a small JSON file up to date,
//! `.live/<its process id>.json` in the notes' folder. `docs/telling-dogear.md` describes it.

use std::fs::{self, File};
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::thread;
use std::time::{Duration, SystemTime};

use serde_json::{Map, Value};

/// An older file was left behind by an app that stopped, or has stopped answering.
const FRESH: Duration = Duration::from_secs(10);
/// The most there can be, so that a mistake in an app can't fill the notes.
const MOST: u64 = 64 * 1024;
const LOG_LINES: usize = 300;

/// What was so when the shortcut was pressed.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Told {
    /// The git branch the app's folder is on.
    pub branch: String,
    /// The end of the app's log.
    pub log: String,
    /// Everything else, as the app said it: the level, the position, the camera.
    pub place: Map<String, Value>,
}

pub fn by(root: &Path, pid: u32) -> Told {
    let path = root.join(".live").join(format!("{pid}.json"));
    let Some(mut place) = said(&path) else { return Told::default() };
    let mut path_in = |name: &str| place.remove(name).and_then(|value| value.as_str().map(PathBuf::from));
    let (log, folder) = (path_in("log"), path_in("folder"));
    Told {
        branch: folder.and_then(|folder| branch(&folder)).unwrap_or_default(),
        log: log.and_then(|log| end_of(&log)).unwrap_or_default(),
        place,
    }
}

fn said(path: &Path) -> Option<Map<String, Value>> {
    let about = fs::metadata(path).ok()?;
    let age = SystemTime::now().duration_since(about.modified().ok()?).unwrap_or_default();
    if age > FRESH || about.len() > MOST {
        return None;
    }
    let read = || serde_json::from_str(fs::read_to_string(path).ok()?.trim_start_matches('\u{feff}')).ok();
    // It may be in the middle of being written.
    read().or_else(|| {
        thread::sleep(Duration::from_millis(30));
        read()
    })
}

/// The last lines of a file that another program may still be writing.
fn end_of(path: &Path) -> Option<String> {
    let mut file = File::open(path).ok()?;
    let length = file.metadata().ok()?.len();
    let from = length.saturating_sub(MOST);
    file.seek(SeekFrom::Start(from)).ok()?;
    let mut bytes = Vec::new();
    file.take(MOST).read_to_end(&mut bytes).ok()?;
    let text = String::from_utf8_lossy(&bytes);
    // The first line is cut in half if the file is longer.
    let whole = if from > 0 { text.split_once('\n').map_or("", |(_, rest)| rest) } else { &text };
    let lines: Vec<&str> = whole.lines().collect();
    Some(lines[lines.len().saturating_sub(LOG_LINES)..].join("\n"))
}

/// The branch that's checked out in this folder, or in one it's inside.
fn branch(folder: &Path) -> Option<String> {
    let git = folder.ancestors().map(|folder| folder.join(".git")).find(|git| git.exists())?;
    // In a worktree it's a file that says where the real one is.
    let git = match fs::read_to_string(&git) {
        Ok(text) => git.parent()?.join(text.trim().strip_prefix("gitdir:")?.trim()),
        Err(_) => git,
    };
    let head = fs::read_to_string(git.join("HEAD")).ok()?;
    let head = head.trim();
    Some(head.strip_prefix("ref: refs/heads/").map_or_else(|| head.chars().take(12).collect(), str::to_string))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn telling(what: &Value) -> tempfile::TempDir {
        let root = tempfile::tempdir().unwrap();
        fs::create_dir(root.path().join(".live")).unwrap();
        fs::write(root.path().join(".live/42.json"), what.to_string()).unwrap();
        root
    }

    #[test]
    fn an_app_that_says_nothing_is_fine() {
        assert_eq!(by(tempfile::tempdir().unwrap().path(), 42), Told::default());
    }

    #[test]
    fn a_game_says_where_you_are() {
        let game = tempfile::tempdir().unwrap();
        fs::create_dir_all(game.path().join(".git")).unwrap();
        fs::create_dir_all(game.path().join("Content")).unwrap();
        fs::write(game.path().join(".git/HEAD"), "ref: refs/heads/fix/black-screen\n").unwrap();
        fs::write(game.path().join("game.log"), "one\ntwo\n").unwrap();
        let root = telling(&json!({
            "level": "Town", "position": { "x": 1.5, "y": 2, "z": 3 },
            "log": game.path().join("game.log"), "folder": game.path().join("Content"),
        }));
        let told = by(root.path(), 42);
        assert_eq!((told.branch.as_str(), told.log.as_str()), ("fix/black-screen", "one\ntwo"));
        assert_eq!(Value::Object(told.place), json!({ "level": "Town", "position": { "x": 1.5, "y": 2, "z": 3 } }));
        assert_eq!(by(root.path(), 43), Told::default());
    }

    #[test]
    fn what_was_left_behind_is_ignored() {
        let root = telling(&json!({ "level": "Town" }));
        let file = File::options().write(true).open(root.path().join(".live/42.json")).unwrap();
        file.set_modified(SystemTime::now() - Duration::from_secs(60)).unwrap();
        assert_eq!(by(root.path(), 42), Told::default());
    }

    #[test]
    fn only_the_end_of_a_long_log_is_kept() {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("long.log");
        let lines: Vec<String> = (0..20_000).map(|n| format!("line {n}")).collect();
        fs::write(&path, lines.join("\n")).unwrap();
        let end = end_of(&path).unwrap();
        assert_eq!(end.lines().count(), LOG_LINES);
        assert!(end.starts_with("line 19700\n") && end.ends_with("line 19999"));
    }

    #[test]
    fn a_worktree_has_its_own_branch() {
        let folder = tempfile::tempdir().unwrap();
        fs::create_dir(folder.path().join("real")).unwrap();
        fs::write(folder.path().join("real/HEAD"), "0123456789abcdef0123\n").unwrap();
        fs::write(folder.path().join(".git"), "gitdir: real\n").unwrap();
        assert_eq!(branch(folder.path()).unwrap(), "0123456789ab");
    }
}
