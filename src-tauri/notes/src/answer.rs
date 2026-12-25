//! Claude's answer to a note, as its server takes it (mcp.rs). It ends in the same files as an
//! answer written by hand, as note.md asks for.

use std::fs;
use std::path::Path;

use serde::{Deserialize, Serialize};

use crate::after::{self, Kind};
use crate::error::{Error, Result};
use crate::note::{Note, Status};
use crate::store::{Store, change_in, read};

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Answer {
    pub fix: String,
    pub branch: String,
    pub steps: Vec<String>,
    /// The app's first version with the fix.
    pub version: String,
    /// Full paths, wherever Claude saved them.
    pub picture: String,
    pub video: String,
    pub is_preview: bool,
    pub why_no_after: String,
}

impl Store {
    /// The note is ready for you to check. Nothing changes unless all of the answer is right.
    pub fn ready_to_check(&self, project: &str, id: &str, answer: Answer) -> Result<Note> {
        let folder = self.folder(project, id)?;
        let answer = answer.trimmed();
        let video = Some(&answer.video).filter(|named| !named.is_empty()).map(|named| after::video(named));
        let picture = Some(&answer.picture).filter(|named| !named.is_empty()).map(|named| after::picture(named));
        let (video, picture) = (video.transpose()?, picture.transpose()?);
        answer.complete(&read(&folder)?, video.is_some(), picture.is_some())?;
        // Copied before it's this one's turn, as a video can take a while.
        let video = video.map(|(from, kind)| Draft::copy(&from, &folder, kind)).transpose()?;
        let picture = picture.map(|(from, kind)| Draft::copy(&from, &folder, kind)).transpose()?;

        let _turn = self.turn();
        open(&read(&folder)?)?;
        let video = video.map(|draft| draft.keep(&folder)).transpose()?.unwrap_or_default();
        let picture = picture.map(|draft| draft.keep(&folder)).transpose()?.unwrap_or_default();
        change_in(&folder, |note| {
            note.status = Status::Check;
            note.fix = answer.fix;
            note.fix_branch = answer.branch;
            note.fix_steps = answer.steps;
            note.fix_version = answer.version;
            note.fix_is_preview = answer.is_preview && !(video.is_empty() && picture.is_empty());
            note.fix_video = video;
            note.fix_picture = picture;
            note.why_no_after = answer.why_no_after;
        })
    }
}

/// Only you close a note, and what you closed stays as it is. A fix for what the note said before isn't an answer to it.
fn open(note: &Note) -> Result<()> {
    if note.status == Status::Fixed {
        return Err(Error::said("The person already marked this note fixed, so its answer can't be changed."));
    }
    if note.unread {
        return Err(Error::said(
            "The person changed this note after you read it, so nothing was saved. Call `read_note` again: the fix may \
             have to do more now.",
        ));
    }
    Ok(())
}

impl Answer {
    fn trimmed(self) -> Self {
        let line = |text: &str| text.split_whitespace().collect::<Vec<_>>().join(" ");
        Self {
            fix: self.fix.trim().to_string(),
            branch: line(&self.branch),
            steps: self.steps.iter().map(|step| line(step)).filter(|step| !step.is_empty()).collect(),
            version: line(&self.version),
            picture: self.picture.trim().to_string(),
            video: self.video.trim().to_string(),
            is_preview: self.is_preview,
            why_no_after: line(&self.why_no_after),
        }
    }

    fn complete(&self, note: &Note, video: bool, picture: bool) -> Result<()> {
        open(note)?;
        if self.fix.is_empty() {
            return Err(Error::said("Say in `fix` what changed, in a sentence or two."));
        }
        if self.why_no_after.is_empty() && note.wants_video() && !video {
            return Err(Error::said(
                "This note has a video, so the person wants to see the fix in one too. Give `after_video`, or say in \
                 `why_no_after` why there isn't one, with an `after_picture` if you can.",
            ));
        }
        if self.why_no_after.is_empty() && !video && !picture {
            return Err(Error::said(
                "Show the fix: give `after_picture`, or say in `why_no_after` why there isn't one.",
            ));
        }
        Ok(())
    }
}

/// A copy that's only there under its own name once it's whole. If it isn't kept, it's deleted.
struct Draft {
    draft: std::path::PathBuf,
    name: String,
    kept: bool,
}

impl Draft {
    fn copy(from: &Path, folder: &Path, kind: Kind) -> Result<Self> {
        let name = kind.name();
        // Not a name that begins with "fix": the notebook would take it for the video.
        let draft = folder.join(format!("after-{}-{name}.tmp", program()));
        let this = Self { draft, name, kept: false };
        copy(from, &this.draft)?;
        Ok(this)
    }

    fn keep(mut self, folder: &Path) -> Result<String> {
        fs::rename(&self.draft, folder.join(&self.name)).map_err(|problem| {
            Error::said(format!("{} couldn't be saved in the note. Is it open somewhere? ({problem})", self.name))
        })?;
        self.kept = true;
        Ok(self.name.clone())
    }
}

/// Two programs can be at the same note.
#[cfg(not(target_family = "wasm"))]
fn program() -> u32 {
    std::process::id()
}

#[cfg(not(target_family = "wasm"))]
fn copy(from: &Path, to: &Path) -> Result<()> {
    fs::copy(from, to)?;
    Ok(())
}

/// In the cloud copy there's only this one.
#[cfg(target_family = "wasm")]
fn program() -> u32 {
    0
}

/// There the file is in memory, and there's no room for it twice.
#[cfg(target_family = "wasm")]
fn copy(from: &Path, to: &Path) -> Result<()> {
    fs::hard_link(from, to)?;
    Ok(())
}

impl Drop for Draft {
    fn drop(&mut self) {
        if !self.kept {
            let _ = fs::remove_file(&self.draft);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::after::tests::mp4;
    use chrono::Local;

    const PNG: &[u8] = b"\x89PNG\r\n\x1a\n...";

    fn noted(clip_seconds: f64) -> (tempfile::TempDir, Store, String) {
        let folder = tempfile::tempdir().unwrap();
        let store = Store::new(folder.path().join("notes"));
        let note = Note { text: "The door is stuck".into(), clip_seconds, ..Note::default() };
        let id = store.create("Town", &note, Local::now()).unwrap().id;
        (folder, store, id)
    }

    fn file(folder: &tempfile::TempDir, name: &str, bytes: &[u8]) -> String {
        fs::write(folder.path().join(name), bytes).unwrap();
        folder.path().join(name).display().to_string()
    }

    fn fixed_it() -> Answer {
        Answer { fix: "Moved the bench.".into(), ..Answer::default() }
    }

    #[test]
    fn an_answer_is_there_to_check_with_its_video_beside_the_note() {
        let (folder, store, id) = noted(10.0);
        let video = file(&folder, "my recording.mp4", &mp4(b"avc1", 100));
        let steps = vec!["Pull".into(), " ".into(), "Build\nit".into()];
        let (branch, version) = ("fix/door".into(), " 0.4.12-dev\n".into());
        let answer = Answer { video, steps, branch, version, is_preview: true, ..fixed_it() };
        store.ready_to_check("Town", &id, answer).unwrap();
        let listed = store.list().remove(0);
        let note = listed.note;
        assert_eq!((note.status, note.fix.as_str()), (Status::Check, "Moved the bench."));
        assert_eq!((note.fix_video.as_str(), note.fix_branch.as_str()), ("fix.mp4", "fix/door"));
        assert_eq!((note.fix_steps.join(", ").as_str(), note.fix_version.as_str()), ("Pull, Build it", "0.4.12-dev"));
        assert!(note.fix_is_preview && listed.folder.join("fix.mp4").is_file());
        assert!(folder.path().join("my recording.mp4").is_file());
        assert_eq!(note.text, "The door is stuck");
    }

    #[test]
    fn an_after_that_note_md_put_in_the_folder_works_too() {
        let (_folder, store, id) = noted(0.0);
        let there = store.folder("Town", &id).unwrap().join("fix.png");
        fs::write(&there, PNG).unwrap();
        let note =
            store.ready_to_check("Town", &id, Answer { picture: there.display().to_string(), ..fixed_it() }).unwrap();
        assert_eq!((note.fix_picture.as_str(), fs::read(there).unwrap().as_slice()), ("fix.png", PNG));
    }

    #[test]
    fn a_wrong_answer_changes_nothing_and_says_whats_wrong() {
        let (folder, store, id) = noted(10.0);
        let picture = file(&folder, "after.png", PNG);
        let bad = file(&folder, "after.mp4", &mp4(b"avc1", 244));
        let said = |answer: Answer| store.ready_to_check("Town", &id, answer).unwrap_err().to_string();
        assert!(said(Answer { picture: picture.clone(), ..fixed_it() }).contains("`after_video`"));
        assert!(said(Answer { why_no_after: "No recorder".into(), ..Answer::default() }).contains("`fix`"));
        assert!(said(Answer { video: bad, picture: picture.clone(), ..fixed_it() }).contains("yuv420p"));
        let listed = store.list().remove(0);
        assert_eq!((listed.note.status, listed.note.fix.as_str()), (Status::New, ""));
        assert_eq!(fs::read_dir(&listed.folder).unwrap().count(), 2, "only note.json and note.md");
        store
            .ready_to_check("Town", &id, Answer { picture, why_no_after: "No recorder".into(), ..fixed_it() })
            .unwrap();
        assert_eq!(store.list()[0].note.fix_picture, "fix.png");
    }

    #[test]
    fn a_note_you_closed_stays_closed() {
        let (_folder, store, id) = noted(0.0);
        store.close("Town", &id).unwrap();
        let answer = Answer { why_no_after: "Nothing to see".into(), ..fixed_it() };
        assert!(store.ready_to_check("Town", &id, answer).is_err());
        assert_eq!(store.list()[0].note.status, Status::Fixed);
    }
}
