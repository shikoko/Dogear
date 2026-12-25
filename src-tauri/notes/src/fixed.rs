//! What the statistics know about each note that was fixed. It's in one file beside the projects' folders, so it's still
//! there once you've deleted the note. Only dates, numbers and its kind: never what you said, and no picture.

use std::collections::BTreeMap;
use std::fs;
use std::io::ErrorKind;
use std::path::Path;

use serde::{Deserialize, Serialize};

use crate::error::{Error, Result};
use crate::moves::written;
use crate::note::{Moved, Status};
use crate::recycle::bin;
use crate::store::{Listed, Store, write_whole};

const FILE: &str = ".fixed.json";

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Fixed {
    pub project: String,
    /// When the note was made. That tells the notes apart, as their names have your words in them.
    pub at: String,
    pub fixed_at: String,
    /// How many fixes it took.
    pub tries: usize,
    /// One of the kinds that are always the same (labels.rs), so not a word of yours. Empty if it had none.
    #[serde(skip_serializing_if = "String::is_empty")]
    pub kind: String,
    pub moved: Vec<Moved>,
}

impl Fixed {
    fn of(listed: &Listed) -> Self {
        let note = &listed.note;
        // An older version of Dogear didn't say when. Marking it fixed was most likely the last change.
        let fixed_at = if note.fixed_at.is_empty() { written(&listed.folder) } else { note.fixed_at.clone() };
        Self {
            project: listed.project.clone(),
            at: note.at.clone(),
            fixed_at,
            tries: note.still_wrong.len() + 1,
            kind: note.kind.clone(),
            moved: note.moved.clone(),
        }
    }
}

/// By when the notes were made.
fn read(path: &Path) -> Result<BTreeMap<String, Fixed>> {
    let text = match fs::read(path) {
        Ok(text) => text,
        Err(problem) if problem.kind() == ErrorKind::NotFound => return Ok(BTreeMap::new()),
        Err(problem) => return Err(problem.into()),
    };
    let kept: Vec<Fixed> = serde_json::from_slice(&text)
        .map_err(|problem| Error::said(format!("{} couldn't be read: {problem}", path.display())))?;
    Ok(kept.into_iter().map(|it| (it.at.clone(), it)).collect())
}

impl Store {
    /// Every note you marked fixed, with the ones you've deleted since. A file that can't be read is left as it is, as
    /// nothing else knows about the deleted ones.
    pub fn fixed(&self) -> Result<Vec<Fixed>> {
        let _turn = self.turn();
        let path = self.root().join(FILE);
        let kept = read(&path)?;
        let mut all = kept.clone();
        for listed in self.list().iter().filter(|it| it.unreadable.is_empty() && !it.note.at.is_empty()) {
            if listed.note.status == Status::Fixed {
                all.insert(listed.note.at.clone(), Fixed::of(listed));
            } else {
                // You're checking it again.
                all.remove(&listed.note.at);
            }
        }
        let changed = all != kept;
        let all: Vec<Fixed> = all.into_values().collect();
        if changed {
            write_whole(&path, &serde_json::to_vec_pretty(&all)?)?;
        }
        Ok(all)
    }

    /// To the Recycle Bin, so it can be brought back. If it was fixed, the statistics still count it.
    pub fn bin(&self, project: &str, id: &str) -> Result<()> {
        let folder = self.folder(project, id)?;
        // You asked for it to go, so it goes either way.
        let _ = self.fixed();
        let _ = self.keep_answers(project, id);
        bin(&folder)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::note::Note;
    use chrono::{DateTime, Local};

    fn store() -> (tempfile::TempDir, Store) {
        let folder = tempfile::tempdir().unwrap();
        let store = Store::new(folder.path().to_path_buf());
        (folder, store)
    }

    fn make(store: &Store, text: &str) -> Listed {
        let now = Local::now();
        store.create("Town", &Note { text: text.into(), at: now.to_rfc3339(), ..Note::default() }, now).unwrap()
    }

    #[test]
    fn a_fixed_note_still_counts_once_its_deleted() {
        let (folder, store) = store();
        let made = make(&store, "The secret bench");
        store.give("Town", &made.id).unwrap();
        store.change("Town", &made.id, |note| (note.status, note.fix) = (Status::Check, "Moved it".into())).unwrap();
        store.send_back("Town", &made.id, "Still in the way").unwrap();
        store.change("Town", &made.id, |note| (note.status, note.fix) = (Status::Check, "Again".into())).unwrap();
        make(&store, "Not fixed yet");
        assert!(store.fixed().unwrap().is_empty());
        store.label("Town", &made.id, "behaviour", "Benches").unwrap();
        store.close("Town", &made.id).unwrap();
        let fixed = store.fixed().unwrap();
        assert_eq!(fixed[0].kind, "behaviour");
        // Not to the Recycle Bin, as this is a test.
        fs::remove_dir_all(&made.folder).unwrap();
        assert_eq!(store.fixed().unwrap(), fixed);
        assert_eq!((fixed.len(), fixed[0].project.as_str(), fixed[0].tries, fixed[0].moved.len()), (1, "Town", 2, 5));
        assert!(DateTime::parse_from_rfc3339(&fixed[0].fixed_at).is_ok());
        let kept = fs::read_to_string(folder.path().join(FILE)).unwrap();
        assert!(!kept.to_lowercase().contains("bench") && !kept.contains("in the way"), "{kept}");
    }

    #[test]
    fn a_note_you_check_again_doesnt_count() {
        let (_folder, store) = store();
        let made = make(&store, "Too dark");
        store.close("Town", &made.id).unwrap();
        assert_eq!(store.fixed().unwrap().len(), 1);
        store.check_again("Town", &made.id).unwrap();
        assert!(store.fixed().unwrap().is_empty());
    }

    #[test]
    fn a_note_from_before_there_was_a_date_gets_one() {
        let (_folder, store) = store();
        let made = make(&store, "Too dark");
        store.change("Town", &made.id, |note| note.status = Status::Fixed).unwrap();
        assert!(DateTime::parse_from_rfc3339(&store.fixed().unwrap()[0].fixed_at).is_ok());
    }

    #[test]
    fn a_broken_file_is_left_alone() {
        let (folder, store) = store();
        let made = make(&store, "Too dark");
        fs::write(folder.path().join(FILE), "[{").unwrap();
        store.close("Town", &made.id).unwrap();
        assert!(store.fixed().is_err());
        assert_eq!(fs::read_to_string(folder.path().join(FILE)).unwrap(), "[{");
    }
}
