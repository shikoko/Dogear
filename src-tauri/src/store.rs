//! The notes on disk: a folder for each project, and in it a folder for each note. They're
//! ordinary files, so Claude (or anything else) can read them without Dogear.

use std::fs;
use std::hash::{DefaultHasher, Hash, Hasher};
use std::io::ErrorKind;
use std::path::{Component, Path, PathBuf};
use std::sync::Mutex;

use chrono::{DateTime, Local};
use serde::Serialize;

use crate::error::{Error, Result};
use crate::fix_files::{set_aside, stamp_of};
use crate::moves;
use crate::note::{Again, Note, Status};
use crate::page::for_claude;
use crate::plans::write_guide_beside;
use crate::turns::{self, Turn};

/// A note and where it is. A note whose file can't be read is still listed, saying why.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Listed {
    pub project: String,
    pub id: String,
    pub folder: PathBuf,
    pub note: Note,
    pub unreadable: String,
    /// Changes with Claude's pictures and videos, so that the notebook reads them again.
    pub fix_stamp: u32,
}

const GONE: &str = "That note isn't there any more.";

pub struct Store {
    root: PathBuf,
    /// One change at a time: the clip is added to a note while you may be changing it.
    changing: Mutex<()>,
    /// The same, for the answers to a test plan (plans.rs).
    answering: Mutex<()>,
}

/// A name Windows takes for a folder.
pub fn folder_name(name: &str) -> String {
    let clean: String =
        name.chars().map(|c| if c.is_control() || r#"<>:"/\|?*"#.contains(c) { ' ' } else { c }).collect();
    let clean = clean.split_whitespace().collect::<Vec<_>>().join(" ");
    let clean: String = clean.chars().take(60).collect();
    let clean = clean.trim_matches([' ', '.']).to_string();
    let stem = clean.split('.').next().unwrap_or_default().to_uppercase();
    let numbered =
        |word: &str| stem.strip_prefix(word).is_some_and(|n| n.len() == 1 && n != "0" && n.parse::<u8>().is_ok());
    let reserved = ["CON", "PRN", "AUX", "NUL"].contains(&stem.as_str()) || numbered("COM") || numbered("LPT");
    if clean.is_empty() || reserved { format!("Project {clean}").trim().to_string() } else { clean }
}

/// The start of what you said, for the folder's name: "bench-blocks-the-door".
fn slug(text: &str) -> String {
    let words: String = text.to_lowercase().chars().map(|c| if c.is_alphanumeric() { c } else { ' ' }).collect();
    let words = words.split_whitespace().take(6).collect::<Vec<_>>().join("-");
    words.chars().take(48).collect::<String>().trim_matches('-').to_string()
}

pub(crate) fn read(folder: &Path) -> Result<Note> {
    let text = fs::read_to_string(folder.join("note.json"))?;
    // PowerShell starts files with an invisible mark that JSON doesn't allow.
    Ok(serde_json::from_str(text.trim_start_matches('\u{feff}'))?)
}

/// Written next to it first, so a crash can't leave half a file.
pub fn write_whole(path: &Path, bytes: &[u8]) -> Result<()> {
    let draft = path.with_extension("tmp");
    fs::write(&draft, bytes)?;
    fs::rename(&draft, path)?;
    Ok(())
}

pub(crate) fn write(folder: &Path, note: &Note) -> Result<()> {
    write_whole(&folder.join("note.json"), &serde_json::to_vec_pretty(note)?)
}

pub(crate) fn write_page(folder: &Path, note: &Note) -> Result<()> {
    // note.md says that this is there. The note matters more, so it's written either way.
    let _ = write_guide_beside(folder);
    write_whole(&folder.join("note.md"), for_claude(note).as_bytes())
}

/// While it's your turn.
pub(crate) fn change_in(folder: &Path, change: impl FnOnce(&mut Note)) -> Result<Note> {
    let mut note = read(folder)?;
    let before = moves::before(folder, &mut note);
    change(&mut note);
    moves::after(before, &mut note);
    write(folder, &note)?;
    Ok(note)
}

/// It's Claude's now, and note.md asks for what this version of Dogear asks for.
fn to_claude(note: &mut Note) {
    note.status = Status::Claude;
    note.unread = false;
    note.asked_for_video = note.wants_video();
}

impl Store {
    pub fn new(root: PathBuf) -> Self {
        Self { root, changing: Mutex::new(()), answering: Mutex::new(()) }
    }

    pub fn root(&self) -> &Path {
        &self.root
    }

    /// Hold it for the whole of a change, with the files that belong to it.
    pub(crate) fn turn(&self) -> Turn<'_> {
        turns::wait(&self.root, turns::NOTES, &self.changing)
    }

    /// The same, for the answers to a test plan (plans.rs).
    pub(crate) fn turn_to_answer(&self) -> Turn<'_> {
        turns::wait(&self.root, turns::ANSWERS, &self.answering)
    }

    /// Starts a note with your words, before its picture and clip are made: whatever happens
    /// to those, what you said is safe.
    pub fn create(&self, project: &str, note: &Note, at: DateTime<Local>) -> Result<Listed> {
        let project = folder_name(project);
        let parent = self.root.join(&project);
        fs::create_dir_all(&parent)?;
        let name = format!("{} {}", at.format("%Y-%m-%d %H%M%S"), slug(&note.text)).trim().to_string();
        let mut id = name.clone();
        for number in 2.. {
            match fs::create_dir(parent.join(&id)) {
                Ok(()) => break,
                Err(problem) if problem.kind() == ErrorKind::AlreadyExists => id = format!("{name} {number}"),
                Err(problem) => return Err(problem.into()),
            }
        }
        let folder = parent.join(&id);
        let note = Note { asked_for_video: note.wants_video(), ..note.clone() };
        write(&folder, &note)?;
        write_page(&folder, &note)?;
        Ok(Listed { project, id, folder, note, unreadable: String::new(), fix_stamp: 0 })
    }

    /// The note's folder, making sure it is one: these names come from the window.
    pub fn folder(&self, project: &str, id: &str) -> Result<PathBuf> {
        let folder = self.root.join(project).join(id);
        if is_plain(project) && is_plain(id) && folder.join("note.json").is_file() {
            Ok(folder)
        } else {
            Err(Error::said(GONE))
        }
    }

    pub fn change(&self, project: &str, id: &str, change: impl FnOnce(&mut Note)) -> Result<Note> {
        let _turn = self.turn();
        change_in(&self.folder(project, id)?, change)
    }

    /// The same, for something that note.md says too.
    pub fn change_page(&self, project: &str, id: &str, change: impl FnOnce(&mut Note)) -> Result<()> {
        let note = self.change(project, id, change)?;
        write_page(&self.folder(project, id)?, &note)
    }

    /// It was copied for Claude. An older version of Dogear may have written its note.md.
    pub fn give(&self, project: &str, id: &str) -> Result<()> {
        let _turn = self.turn();
        let folder = self.folder(project, id)?;
        write_page(&folder, &change_in(&folder, to_claude)?)
    }

    /// It's fixed. Its videos are kept for a while from now (old_videos.rs).
    pub fn close(&self, project: &str, id: &str) -> Result<()> {
        self.change(project, id, |note| {
            note.status = Status::Fixed;
            note.fixed_at = Local::now().to_rfc3339();
        })?;
        // If it can't be counted, it's still fixed. The statistics say what's wrong.
        let _ = self.fixed();
        Ok(())
    }

    /// The fix didn't do it: adds what you said about it, and gives the note back to Claude.
    pub fn send_back(&self, project: &str, id: &str, text: &str) -> Result<()> {
        let _turn = self.turn();
        let folder = self.folder(project, id)?;
        let note = change_in(&folder, |note| {
            let fix = std::mem::take(&mut note.fix);
            let picture = std::mem::take(&mut note.fix_picture);
            let fix_branch = std::mem::take(&mut note.fix_branch);
            let fix_steps = std::mem::take(&mut note.fix_steps);
            let video = std::mem::take(&mut note.fix_video);
            let number = note.still_wrong.len() + 1;
            note.still_wrong.push(Again {
                fix,
                fix_branch,
                fix_steps,
                fix_picture: set_aside(&folder, &picture, number),
                fix_video: set_aside(&folder, &video, number),
                fix_version: std::mem::take(&mut note.fix_version),
                fix_is_preview: std::mem::take(&mut note.fix_is_preview),
                why_no_after: std::mem::take(&mut note.why_no_after),
                text: text.to_string(),
                ..Again::default()
            });
            note.fixed_at.clear();
            to_claude(note);
        })?;
        write_page(&folder, &note)
    }

    /// Takes back Fixed or Still wrong, so the note is there to check again.
    pub fn check_again(&self, project: &str, id: &str) -> Result<()> {
        let _turn = self.turn();
        let folder = self.folder(project, id)?;
        let mut taken_back = true;
        let note = change_in(&folder, |note| match note.status {
            Status::Fixed => {
                note.status = Status::Check;
                note.fixed_at.clear();
            }
            // Claude hasn't answered yet.
            Status::Claude if note.fix.is_empty() => match note.still_wrong.pop() {
                Some(again) => {
                    note.fix = again.fix;
                    note.fix_branch = again.fix_branch;
                    note.fix_steps = again.fix_steps;
                    note.fix_picture = again.fix_picture;
                    note.fix_video = again.fix_video;
                    note.fix_version = again.fix_version;
                    note.fix_is_preview = again.fix_is_preview;
                    note.why_no_after = again.why_no_after;
                    note.status = Status::Check;
                }
                None => taken_back = false,
            },
            _ => taken_back = false,
        })?;
        if !taken_back {
            return Err(Error::said("That note has changed since, so it can't be checked again."));
        }
        write_page(&folder, &note)
    }

    /// Changes when any note is made, changed or deleted, by Dogear or by anything else.
    pub fn stamp(&self) -> u64 {
        let mut hasher = DefaultHasher::new();
        for (_, parent) in folders(&self.root) {
            for (_, folder) in folders(&parent) {
                // The folder's own time changes when a file is added to it, as a video of the fix is.
                let changed = [&folder, &folder.join("note.json")]
                    .map(|path| fs::metadata(path).and_then(|file| file.modified()).ok());
                (stamp_of(&folder), folder, changed).hash(&mut hasher);
            }
        }
        self.plans_stamp().hash(&mut hasher);
        hasher.finish()
    }

    /// One note, as `list` gives it.
    pub fn one(&self, project: &str, id: &str) -> Result<Listed> {
        let folder = self.folder(project, id)?;
        listed(project, id.to_string(), folder).ok_or_else(|| Error::said(GONE))
    }

    /// Every note, the newest first.
    pub fn list(&self) -> Vec<Listed> {
        let mut notes = Vec::new();
        for (project, parent) in folders(&self.root) {
            notes.extend(folders(&parent).into_iter().filter_map(|(id, folder)| listed(&project, id, folder)));
        }
        // The names start with the date and time.
        notes.sort_by(|a, b| b.id.cmp(&a.id));
        notes
    }
}

/// None if there's no note in the folder.
fn listed(project: &str, id: String, folder: PathBuf) -> Option<Listed> {
    let (note, unreadable) = match read(&folder) {
        Ok(note) => (note, String::new()),
        Err(Error::File(problem)) if problem.kind() == ErrorKind::NotFound => return None,
        Err(problem) => (Note::default(), problem.to_string()),
    };
    let fix_stamp = stamp_of(&folder);
    Some(Listed { project: project.to_string(), id, folder, note, unreadable, fix_stamp })
}

pub(crate) fn bin(path: &Path) -> Result<()> {
    trash::delete(path).map_err(|problem| Error::said(format!("It couldn't be moved to the Recycle Bin: {problem}")))
}

/// A name of a file or a folder, and not a way out of the one it's in.
pub(crate) fn is_plain(name: &str) -> bool {
    let mut parts = Path::new(name).components();
    matches!((parts.next(), parts.next()), (Some(Component::Normal(_)), None))
}

pub(crate) fn folders(parent: &Path) -> Vec<(String, PathBuf)> {
    let Ok(entries) = fs::read_dir(parent) else { return Vec::new() };
    entries
        .flatten()
        .filter(|entry| entry.path().is_dir())
        .filter_map(|entry| Some((entry.file_name().into_string().ok()?, entry.path())))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::note::Status;
    use chrono::TimeZone;

    fn store() -> (tempfile::TempDir, Store) {
        let folder = tempfile::tempdir().unwrap();
        let store = Store::new(folder.path().to_path_buf());
        (folder, store)
    }

    fn at(minute: u32) -> DateTime<Local> {
        Local.with_ymd_and_hms(2026, 12, 24, 2, minute, 0).unwrap()
    }

    fn saying(text: &str) -> Note {
        Note { text: text.into(), ..Note::default() }
    }

    #[test]
    fn a_note_can_be_made_changed_and_listed() {
        let (_folder, store) = store();
        store.create("Feast", &saying("Older"), at(1)).unwrap();
        let made = store.create("Feast", &saying("This bench is blocking the door!"), at(2)).unwrap();
        assert_eq!(made.id, "2026-12-24 020200 this-bench-is-blocking-the-door");
        assert!(made.folder.join("note.md").is_file());
        store.change("Feast", &made.id, |note| note.status = Status::Claude).unwrap();
        let notes = store.list();
        assert_eq!(notes.len(), 2);
        assert_eq!((notes[0].id.as_str(), notes[0].note.status), (made.id.as_str(), Status::Claude));
    }

    #[test]
    fn two_notes_in_the_same_second_both_stay() {
        let (_folder, store) = store();
        let first = store.create("A", &saying("Same"), at(1)).unwrap();
        let second = store.create("A", &saying("Same"), at(1)).unwrap();
        assert_ne!(first.id, second.id);
        assert_eq!(store.list().len(), 2);
    }

    #[test]
    fn a_file_saved_by_powershell_reads() {
        let (_folder, store) = store();
        let made = store.create("A", &saying("Hi"), at(1)).unwrap();
        fs::write(made.folder.join("note.json"), "\u{feff}{ \"text\": \"Hi\", \"status\": \"check\" }").unwrap();
        assert_eq!(store.list()[0].note.status, Status::Check);
    }

    #[test]
    fn a_broken_file_is_listed_not_hidden() {
        let (_folder, store) = store();
        let made = store.create("A", &saying("Hi"), at(1)).unwrap();
        fs::write(made.folder.join("note.json"), "{ \"text\": ").unwrap();
        assert!(!store.list()[0].unreadable.is_empty());
    }

    #[test]
    fn a_note_that_goes_back_keeps_what_was_tried() {
        let (_folder, store) = store();
        let made = store.create("A", &saying("Blocked"), at(1)).unwrap();
        store.change("A", &made.id, |note| (note.status, note.fix) = (Status::Check, "Moved it".into())).unwrap();
        store
            .change("A", &made.id, |note| {
                note.fix_picture = "fix.png".into();
                note.fix_video = "fix.mp4".into();
                note.fix_is_preview = true;
                note.fix_version = "1.5".into();
                note.fix_branch = "fix/bench".into();
                note.fix_steps = vec!["Pull".into()];
            })
            .unwrap();
        let before = store.list().remove(0).note;
        fs::write(made.folder.join("fix.png"), "first try").unwrap();
        fs::write(made.folder.join("fix.mp4"), "first video").unwrap();
        store.send_back("A", &made.id, "It's in the wall").unwrap();
        let note = store.list().remove(0).note;
        assert_eq!((note.text.as_str(), note.status, note.fix.as_str()), ("Blocked", Status::Claude, ""));
        assert_eq!(
            note.still_wrong,
            [Again {
                fix: "Moved it".into(),
                fix_branch: "fix/bench".into(),
                fix_steps: vec!["Pull".into()],
                fix_picture: "fix-1.png".into(),
                fix_video: "fix-1.mp4".into(),
                fix_is_preview: true,
                fix_version: "1.5".into(),
                text: "It's in the wall".into(),
                ..Again::default()
            }]
        );
        assert!(fs::read_to_string(made.folder.join("note.md")).unwrap().contains("> It's in the wall"));
        assert_eq!((note.fix_picture.as_str(), note.fix_branch.as_str(), note.fix_steps.len()), ("", "", 0));
        assert_eq!(fs::read_to_string(made.folder.join("fix-1.png")).unwrap(), "first try");
        assert!(
            note.fix_video.is_empty()
                && note.fix_version.is_empty()
                && !note.fix_is_preview
                && made.folder.join("fix-1.mp4").is_file()
        );
        // And back again.
        store.check_again("A", &made.id).unwrap();
        assert_eq!(
            store.list().remove(0).note,
            Note { fix_picture: "fix-1.png".into(), fix_video: "fix-1.mp4".into(), ..before }
        );
        assert!(!fs::read_to_string(made.folder.join("note.md")).unwrap().contains("in the wall"));
    }

    #[test]
    fn a_fixed_note_can_be_checked_again_with_its_clip() {
        let (_folder, store) = store();
        let made = store.create("A", &Note { clip: "clip.mp4".into(), ..saying("Hi") }, at(1)).unwrap();
        fs::write(made.folder.join("clip.mp4"), "video").unwrap();
        store.close("A", &made.id).unwrap();
        assert!(!store.list().remove(0).note.fixed_at.is_empty());
        store.check_again("A", &made.id).unwrap();
        let note = store.list().remove(0).note;
        assert_eq!((note.status, note.clip.as_str(), note.fixed_at.as_str()), (Status::Check, "clip.mp4", ""));
        assert!(made.folder.join("clip.mp4").is_file());
        assert!(store.check_again("A", &made.id).is_err(), "it's already there to check");
    }

    #[test]
    fn a_note_claude_answered_isnt_taken_back() {
        let (_folder, store) = store();
        let made = store.create("A", &saying("Blocked"), at(1)).unwrap();
        store.change("A", &made.id, |note| (note.status, note.fix) = (Status::Check, "Moved it".into())).unwrap();
        store.send_back("A", &made.id, "Still there").unwrap();
        store.change("A", &made.id, |note| note.fix = "Moved it again".into()).unwrap();
        assert!(store.check_again("A", &made.id).is_err());
        assert_eq!(store.list().remove(0).note.still_wrong.len(), 1);
    }

    #[test]
    fn an_older_note_asks_for_a_video_once_its_given_to_claude() {
        let (_folder, store) = store();
        let made = store.create("A", &Note { clip_seconds: 10.0, ..saying("Hi") }, at(1)).unwrap();
        assert!(made.note.asked_for_video);
        store.change("A", &made.id, |note| note.asked_for_video = false).unwrap();
        fs::write(made.folder.join("note.md"), "what an older version wrote").unwrap();
        store.give("A", &made.id).unwrap();
        let note = store.list().remove(0).note;
        assert!(note.asked_for_video && note.status == Status::Claude);
        assert!(fs::read_to_string(made.folder.join("note.md")).unwrap().contains("fixVideo"));
    }

    #[test]
    fn changes_from_outside_are_noticed() {
        let (_folder, store) = store();
        let empty = store.stamp();
        let made = store.create("A", &saying("Hi"), at(1)).unwrap();
        let written = store.stamp();
        assert_ne!(empty, written);
        assert_eq!(written, store.stamp());
        let later = std::time::SystemTime::now() + std::time::Duration::from_secs(5);
        let file = fs::File::options().write(true).open(made.folder.join("note.json")).unwrap();
        file.set_modified(later).unwrap();
        let changed = store.stamp();
        assert_ne!(written, changed);
        std::thread::sleep(std::time::Duration::from_millis(20));
        fs::write(made.folder.join("fix.mp4"), "video").unwrap();
        assert_ne!(changed, store.stamp());
    }

    #[test]
    fn only_notes_can_be_reached() {
        let (_folder, store) = store();
        store.create("A", &saying("Hi"), at(1)).unwrap();
        for (project, id) in [("..", "A"), ("A", ".."), ("A", "../A"), ("", ""), ("A", "missing")] {
            assert!(store.folder(project, id).is_err(), "{project} / {id}");
        }
    }

    #[test]
    fn project_names_make_safe_folders() {
        assert_eq!(folder_name("Feast: of/the  Forgotten?"), "Feast of the Forgotten");
        assert_eq!(folder_name("con"), "Project con");
        assert_eq!(folder_name("COM1.x"), "Project COM1.x");
        assert_eq!(folder_name("Comfy"), "Comfy");
        assert_eq!(folder_name(" .. "), "Project");
    }
}
