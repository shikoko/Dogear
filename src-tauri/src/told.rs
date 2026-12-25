//! What an app tells Dogear about itself, if it does: where you are in it, its log, and the
//! folder it's made in. No app has to. One that wants to keeps a small JSON file up to date,
//! `<its process id>.json` in `live_folder`. `docs/telling-dogear.md` describes it.
//!
//! Its paths are read again for every note and never remembered: the app may have been moved.

use std::fs::{self, File};
use std::io::{ErrorKind, Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::thread;
use std::time::{Duration, SystemTime};

use serde_json::{Map, Value};

/// An older file was left behind by an app that stopped, or has stopped answering.
const FRESH: Duration = Duration::from_secs(10);
/// The most there can be, so that a mistake in an app can't fill the notes.
const MOST: u64 = 64 * 1024;
const LOG_LINES: usize = 300;
/// The app can take you to where a note was made.
pub const CAN_TAKE_YOU: &str = "takesYouThere";
/// How that went, the last time.
pub const WENT: &str = "went";
/// The first words of the commands that the app runs for you.
pub const RUNS: &str = "runsCommands";
/// How the last one went.
pub const RAN: &str = "ran";

/// What was so when the shortcut was pressed.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Told {
    /// The git branch the app's folder is on.
    pub branch: String,
    /// The end of the app's log.
    pub log: String,
    /// Everything else, as the app said it: the level, the position, the camera.
    pub place: Map<String, Value>,
    /// What the app said that couldn't be read, and why. Saying nothing isn't a problem.
    pub problem: String,
}

/// Where apps write. It's always in the signed-in user's own folder, even if the notes are
/// kept somewhere else: an app can't know where that is.
pub fn live_folder() -> Option<PathBuf> {
    std::env::home_dir().map(|home| home.join("Dogear").join(".live"))
}

/// What the app with this process id says now.
pub fn by(live: &Path, pid: u32) -> Told {
    match said_again(&live.join(format!("{pid}.json"))) {
        Ok(Some(place)) => understood(place),
        Ok(None) => Told::default(),
        Err(why) => {
            let problem = format!("There's no position, log or git branch, because the app's live file {why}.");
            Told { problem, ..Told::default() }
        }
    }
}

/// All that the app with this process id says now, if it can be read.
pub fn now(live: &Path, pid: u32) -> Option<Map<String, Value>> {
    said(&live.join(format!("{pid}.json"))).ok().flatten()
}

/// The folder each running app says it's made in.
pub fn folders(live: &Path) -> Vec<(u32, PathBuf)> {
    let folder = |said: &Map<String, Value>| Some(PathBuf::from(said.get("folder")?.as_str()?));
    all(live).into_iter().filter_map(|(pid, said)| Some((pid, folder(&said)?))).collect()
}

/// What every running app says now, by its process id.
pub fn all(live: &Path) -> Vec<(u32, Map<String, Value>)> {
    let files = fs::read_dir(live).into_iter().flatten().flatten().map(|file| file.path());
    files
        .filter(|path| path.extension().is_some_and(|ending| ending == "json"))
        .filter_map(|path| {
            let pid = path.file_stem()?.to_str()?.parse().ok()?;
            Some((pid, said_again(&path).ok()??))
        })
        .collect()
}

/// It may be in the middle of being written, or of being put in place, so it's tried a few times.
fn said_again(path: &Path) -> Result<Option<Map<String, Value>>, String> {
    let mut read = said(path);
    for _ in 0..2 {
        if read.is_ok() {
            break;
        }
        thread::sleep(Duration::from_millis(30));
        read = said(path);
    }
    read
}

fn understood(mut place: Map<String, Value>) -> Told {
    // They're about what you can ask the app for (ask.rs), and not about where you are.
    for name in [CAN_TAKE_YOU, WENT, RUNS, RAN] {
        place.remove(name);
    }
    let mut problems = Vec::new();
    let mut read = |name: &str, what: &str, how: fn(&Path) -> Result<String, String>| {
        let Some(value) = place.remove(name) else { return String::new() };
        let path = Path::new(value.as_str().unwrap_or_default());
        let read = if path.is_absolute() { how(path) } else { Err("the app didn't give its full path".into()) };
        read.unwrap_or_else(|why| {
            problems.push(format!("The app's {what} couldn't be read: {why}."));
            String::new()
        })
    };
    let log = read("log", "log", end_of);
    let branch = read("folder", "git branch", branch);
    Told { branch, log, place, problem: problems.join(" ") }
}

/// What the file says, None if there isn't one, or what's wrong with it.
fn said(path: &Path) -> Result<Option<Map<String, Value>>, String> {
    let about = match fs::metadata(path) {
        Ok(about) => about,
        Err(problem) if problem.kind() == ErrorKind::NotFound => return Ok(None),
        Err(problem) => return Err(format!("couldn't be read: {problem}")),
    };
    let written = about.modified().map_err(|problem| format!("couldn't be read: {problem}"))?;
    let age = SystemTime::now().duration_since(written).unwrap_or_default();
    if age > FRESH {
        return Err(format!("was last written {} seconds before", age.as_secs()));
    }
    if about.len() > MOST {
        return Err(format!("is bigger than {} KB", MOST / 1024));
    }
    let bytes = fs::read(path).map_err(|problem| format!("couldn't be read: {problem}"))?;
    let text = String::from_utf8(bytes).map_err(|_| "isn't written as UTF-8".to_string())?;
    let said = serde_json::from_str(text.trim_start_matches('\u{feff}'));
    said.map(Some).map_err(|problem| format!("isn't right: {problem}"))
}

/// The last lines of a file that another program may still be writing.
fn end_of(path: &Path) -> Result<String, String> {
    let read = || -> std::io::Result<(bool, Vec<u8>)> {
        let mut file = File::open(path)?;
        let from = file.metadata()?.len().saturating_sub(MOST);
        file.seek(SeekFrom::Start(from))?;
        let mut bytes = Vec::new();
        file.take(MOST).read_to_end(&mut bytes)?;
        Ok((from > 0, bytes))
    };
    let (cut, bytes) = read().map_err(|problem| format!("{}: {problem}", path.display()))?;
    let text = String::from_utf8_lossy(&bytes);
    // The first line is cut in half if the file is longer.
    let whole = if cut { text.split_once('\n').map_or("", |(_, rest)| rest) } else { &text };
    let lines: Vec<&str> = whole.lines().collect();
    Ok(lines[lines.len().saturating_sub(LOG_LINES)..].join("\n"))
}

/// The branch that's checked out in this folder, or in one it's inside.
pub fn branch(folder: &Path) -> Result<String, String> {
    let git = folder.ancestors().map(|folder| folder.join(".git")).find(|git| git.exists());
    let mut git = git.ok_or_else(|| format!("there's no git in {}", folder.display()))?;
    // In a worktree it's a file that says where the real one is.
    if git.is_file() {
        let text = fs::read_to_string(&git).map_err(|problem| format!("{}: {problem}", git.display()))?;
        let real = text.trim().trim_start_matches("gitdir:").trim();
        git = git.with_file_name(real);
    }
    let head = git.join("HEAD");
    let head = fs::read_to_string(&head).map_err(|problem| format!("{}: {problem}", head.display()))?;
    let head = head.trim();
    Ok(head.strip_prefix("ref: refs/heads/").map_or_else(|| head.chars().take(12).collect(), str::to_string))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    const PID: u32 = 42;

    fn telling(what: &[u8]) -> tempfile::TempDir {
        let live = tempfile::tempdir().unwrap();
        fs::write(live.path().join("42.json"), what).unwrap();
        live
    }

    #[test]
    fn apps_write_in_the_signed_in_users_own_folder() {
        assert_eq!(live_folder().unwrap(), std::env::home_dir().unwrap().join("Dogear/.live"));
    }

    #[test]
    fn an_app_that_says_nothing_is_fine() {
        assert_eq!(by(tempfile::tempdir().unwrap().path(), PID), Told::default());
        assert_eq!(by(Path::new("nowhere at all"), PID), Told::default());
    }

    #[test]
    fn a_game_in_any_folder_says_where_you_are() {
        let anywhere = tempfile::tempdir().unwrap();
        let game = anywhere.path().join("Ștefan").join("My Games");
        fs::create_dir_all(game.join(".git")).unwrap();
        fs::create_dir_all(game.join("Saved/Logs")).unwrap();
        fs::write(game.join(".git/HEAD"), "ref: refs/heads/fix/black-screen\n").unwrap();
        let log = game.join("Saved/Logs/My Game_2.log");
        fs::write(&log, "one\ntwo\n").unwrap();
        let said = json!({
            "level": "Orașul", "position": { "x": 1.5, "y": 2, "z": 3 }, "log": log, "folder": game.join("Saved"),
        });
        let live = telling(said.to_string().as_bytes());
        let told = by(live.path(), PID);
        assert_eq!((told.branch.as_str(), told.log.as_str()), ("fix/black-screen", "one\ntwo"));
        assert_eq!(Value::Object(told.place), json!({ "level": "Orașul", "position": { "x": 1.5, "y": 2, "z": 3 } }));
        assert_eq!(told.problem, "");
        // Another window's app has another process id.
        assert_eq!(by(live.path(), PID + 1), Told::default());
    }

    #[test]
    fn what_cant_be_read_is_said_and_the_rest_is_kept() {
        let empty = tempfile::tempdir().unwrap();
        let said = json!({ "level": "Town", "log": empty.path().join("gone.log"), "folder": "just-a-name" });
        let told = by(telling(said.to_string().as_bytes()).path(), PID);
        assert_eq!(Value::Object(told.place), json!({ "level": "Town" }));
        assert!(told.problem.contains("log couldn't be read") && told.problem.contains("gone.log"));
        assert!(told.problem.contains("git branch couldn't be read: the app didn't give its full path"));

        for (broken, why) in [(&b"{ \"level\": "[..], "isn't right"), (b"\xff\xfe{\0", "isn't written as UTF-8")] {
            let told = by(telling(broken).path(), PID);
            assert!(told.problem.contains(why), "{}", told.problem);
        }
    }

    #[test]
    fn a_file_left_behind_is_ignored_and_said() {
        let live = telling(b"{ \"level\": \"Town\" }");
        let file = File::options().write(true).open(live.path().join("42.json")).unwrap();
        file.set_modified(SystemTime::now() - Duration::from_secs(60)).unwrap();
        let told = by(live.path(), PID);
        assert!(told.place.is_empty() && told.problem.contains("60 seconds before"), "{}", told.problem);
    }

    #[test]
    fn every_running_app_is_known() {
        let live = telling(br#"{ "version": "1.4" }"#);
        fs::write(live.path().join("43.json"), r#"{ "folder": "D:\\Town" }"#).unwrap();
        // One that's half written, one that isn't in its place yet, and what Dogear asks an app.
        for (name, text) in
            [("44.json", r#"{ "vers"#), ("45.tmp", "{}"), ("42.go.json", r#"{ "id": "1" }"#), ("42.run.json", "{}")]
        {
            fs::write(live.path().join(name), text).unwrap();
        }
        let mut pids: Vec<u32> = all(live.path()).into_iter().map(|(pid, _)| pid).collect();
        pids.sort();
        assert_eq!(pids, [PID, 43]);
        assert_eq!(folders(live.path()), [(43, PathBuf::from("D:\\Town"))]);
        fs::remove_file(live.path().join("43.json")).unwrap();
        // Left behind by an app that stopped.
        let file = File::options().write(true).open(live.path().join("42.json")).unwrap();
        file.set_modified(SystemTime::now() - Duration::from_secs(60)).unwrap();
        assert!(all(live.path()).is_empty() && all(Path::new("nowhere at all")).is_empty());
        assert_eq!(now(live.path(), PID), None);
    }

    #[test]
    fn what_you_can_ask_it_for_isnt_a_place() {
        let said = json!({
            "level": "Town", "takesYouThere": true, "went": { "id": "1" }, "runsCommands": ["day"], "ran": { "id": "2" },
        });
        let live = telling(said.to_string().as_bytes());
        assert_eq!(Value::Object(by(live.path(), PID).place), json!({ "level": "Town" }));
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
