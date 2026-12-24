//! The notes on disk: a folder for each project, and in it a folder for each note. They're
//! ordinary files, so Claude (or anything else) can read them without Dogear.

use std::fs;
use std::hash::{DefaultHasher, Hash, Hasher};
use std::io::ErrorKind;
use std::path::{Component, Path, PathBuf};
use std::sync::Mutex;

use chrono::{DateTime, Local};
use serde::Serialize;

use crate::capture::lock;
use crate::error::{Error, Result};
use crate::note::{Again, Note, Status, for_claude};

/// A note and where it is. A note whose file can't be read is still listed, saying why.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Listed {
    pub project: String,
    pub id: String,
    pub folder: PathBuf,
    pub note: Note,
    pub unreadable: String,
}

pub struct Store {
    root: PathBuf,
    /// One change at a time: the clip is added to a note while you may be changing it.
    changing: Mutex<()>,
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

fn read(folder: &Path) -> Result<Note> {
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

fn write(folder: &Path, note: &Note) -> Result<()> {
    write_whole(&folder.join("note.json"), &serde_json::to_vec_pretty(note)?)
}

fn write_page(folder: &Path, note: &Note) -> Result<()> {
    write_whole(&folder.join("note.md"), for_claude(note).as_bytes())
}

/// It's Claude's now, and note.md asks for what this version of Dogear asks for.
fn to_claude(note: &mut Note) {
    note.status = Status::Claude;
    note.asked_for_video = note.wants_video();
}

impl Store {
    pub fn new(root: PathBuf) -> Self {
        Self { root, changing: Mutex::new(()) }
    }

    pub fn root(&self) -> &Path {
        &self.root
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
        Ok(Listed { project, id, folder, note, unreadable: String::new() })
    }

    /// The note's folder, making sure it is one: these names come from the window.
    pub fn folder(&self, project: &str, id: &str) -> Result<PathBuf> {
        let plain = |name: &str| {
            let mut parts = Path::new(name).components();
            matches!((parts.next(), parts.next()), (Some(Component::Normal(_)), None))
        };
        let folder = self.root.join(project).join(id);
        if plain(project) && plain(id) && folder.join("note.json").is_file() {
            Ok(folder)
        } else {
            Err(Error::said("That note isn't there any more."))
        }
    }

    pub fn change(&self, project: &str, id: &str, change: impl FnOnce(&mut Note)) -> Result<Note> {
        let _one = lock(&self.changing);
        let folder = self.folder(project, id)?;
        let mut note = read(&folder)?;
        change(&mut note);
        write(&folder, &note)?;
        Ok(note)
    }

    /// It was copied for Claude. An older version of Dogear may have written its note.md.
    pub fn give(&self, project: &str, id: &str) -> Result<()> {
        let note = self.change(project, id, to_claude)?;
        write_page(&self.folder(project, id)?, &note)
    }

    /// The fix didn't do it: adds what you said about it, and gives the note back to Claude.
    pub fn send_back(&self, project: &str, id: &str, text: &str) -> Result<()> {
        let folder = self.folder(project, id)?;
        let note = self.change(project, id, |note| {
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
                why_no_after: std::mem::take(&mut note.why_no_after),
                text: text.to_string(),
            });
            to_claude(note);
        })?;
        write_page(&folder, &note)
    }

    /// Takes back Fixed or Still wrong, so the note is there to check again.
    pub fn check_again(&self, project: &str, id: &str) -> Result<()> {
        let folder = self.folder(project, id)?;
        let mut taken_back = true;
        let note = self.change(project, id, |note| match note.status {
            Status::Fixed => note.status = Status::Check,
            // Claude hasn't answered yet.
            Status::Claude if note.fix.is_empty() => match note.still_wrong.pop() {
                Some(again) => {
                    note.fix = again.fix;
                    note.fix_branch = again.fix_branch;
                    note.fix_steps = again.fix_steps;
                    note.fix_picture = again.fix_picture;
                    note.fix_video = again.fix_video;
                    note.why_no_after = again.why_no_after;
                    note.status = Status::Check;
                }
                None => taken_back = false,
            },
            _ => taken_back = false,
        })?;
        if !taken_back {
            return Err(Error::said("That note has changed since, so it can't be undone."));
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
                (folder, changed).hash(&mut hasher);
            }
        }
        hasher.finish()
    }

    /// Every note, the newest first.
    pub fn list(&self) -> Vec<Listed> {
        let mut notes = Vec::new();
        for (project, parent) in folders(&self.root) {
            for (id, folder) in folders(&parent) {
                let (note, unreadable) = match read(&folder) {
                    Ok(note) => (note, String::new()),
                    Err(Error::File(problem)) if problem.kind() == ErrorKind::NotFound => continue,
                    Err(problem) => (Note::default(), problem.to_string()),
                };
                notes.push(Listed { project: project.clone(), id, folder, note, unreadable });
            }
        }
        // The names start with the date and time.
        notes.sort_by(|a, b| b.id.cmp(&a.id));
        notes
    }

    /// To the Recycle Bin, so it can be brought back.
    pub fn bin(&self, project: &str, id: &str) -> Result<()> {
        bin(&self.folder(project, id)?)
    }

    /// Fixed notes that still have their clip, because Dogear closed before the minute was over.
    pub fn bin_clips_left_behind(&self) {
        for listed in self.list() {
            if listed.note.status == Status::Fixed && !(listed.note.clip.is_empty() && listed.note.fix_video.is_empty())
            {
                // If it can't be, the clip stays and the note still shows it.
                let _ = self.bin_clip_if_fixed(&listed.project, &listed.id);
            }
        }
    }

    /// Videos take the most room, and aren't needed once the note is fixed: neither yours nor Claude's.
    pub fn bin_clip_if_fixed(&self, project: &str, id: &str) -> Result<()> {
        let folder = self.folder(project, id)?;
        let note = read(&folder)?;
        if note.status != Status::Fixed {
            return Ok(());
        }
        let mut videos = vec!["clip.mp4", "frames"];
        let from_claude =
            note.still_wrong.iter().map(|again| again.fix_video.as_str()).chain([note.fix_video.as_str()]);
        // Claude wrote these names.
        videos.extend(from_claude.filter(|name| name.starts_with("fix") && is_here(&folder, name)));
        for name in videos {
            if folder.join(name).exists() {
                bin(&folder.join(name))?;
            }
        }
        self.change(project, id, |note| {
            note.clip.clear();
            note.frames.clear();
            note.fix_video.clear();
            note.still_wrong.iter_mut().for_each(|again| again.fix_video.clear());
        })?;
        Ok(())
    }
}

fn bin(path: &Path) -> Result<()> {
    trash::delete(path).map_err(|problem| Error::said(format!("It couldn't be moved to the Recycle Bin: {problem}")))
}

fn folders(parent: &Path) -> Vec<(String, PathBuf)> {
    let Ok(entries) = fs::read_dir(parent) else { return Vec::new() };
    entries
        .flatten()
        .filter(|entry| entry.path().is_dir())
        .filter_map(|entry| Some((entry.file_name().into_string().ok()?, entry.path())))
        .collect()
}

/// Gives the picture or video of a fix that didn't do it a name of its own, as the next one is saved
/// under the same name. Only for a file in the note's folder: Claude wrote the name.
fn set_aside(folder: &Path, picture: &str, number: usize) -> String {
    let name = Path::new(picture);
    if !is_here(folder, picture) {
        return String::new();
    }
    // Never the picture you took, say.
    if !picture.starts_with("fix") {
        return picture.to_string();
    }
    let ending = name.extension().and_then(|ending| ending.to_str()).unwrap_or("png");
    let kept = format!("fix-{number}.{ending}");
    fs::rename(folder.join(name), folder.join(&kept)).map_or_else(|_| picture.to_string(), |()| kept)
}

/// It names a file that's in the note's folder, and nothing outside it.
fn is_here(folder: &Path, name: &str) -> bool {
    Path::new(name).file_name() == Some(Path::new(name).as_os_str()) && folder.join(name).is_file()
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
                why_no_after: String::new(),
                text: "It's in the wall".into()
            }]
        );
        assert!(fs::read_to_string(made.folder.join("note.md")).unwrap().contains("> It's in the wall"));
        assert_eq!((note.fix_picture.as_str(), note.fix_branch.as_str(), note.fix_steps.len()), ("", "", 0));
        assert_eq!(fs::read_to_string(made.folder.join("fix-1.png")).unwrap(), "first try");
        assert!(note.fix_video.is_empty() && made.folder.join("fix-1.mp4").is_file());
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
        store.change("A", &made.id, |note| note.status = Status::Fixed).unwrap();
        store.check_again("A", &made.id).unwrap();
        store.bin_clip_if_fixed("A", &made.id).unwrap();
        let note = store.list().remove(0).note;
        assert_eq!((note.status, note.clip.as_str()), (Status::Check, "clip.mp4"));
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
    fn only_a_picture_of_a_fix_is_set_aside() {
        let folder = tempfile::tempdir().unwrap();
        fs::write(folder.path().join("picture.png"), "yours").unwrap();
        assert_eq!(set_aside(folder.path(), "picture.png", 1), "picture.png");
        assert_eq!(set_aside(folder.path(), "../fix.png", 1), "");
        assert_eq!(set_aside(folder.path(), "fix.png", 1), "");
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
