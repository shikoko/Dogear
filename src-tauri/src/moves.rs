//! When a note went to Claude, came back and was marked fixed. The statistics tell from it who a note was waiting for.

use std::fs;
use std::path::Path;

use chrono::{DateTime, Local};

use crate::note::{Moved, Note, Status};

/// Where a note was before a change, and how many fixes hadn't done it.
pub type Before = (Status, usize);

/// Call it before the change.
pub fn before(folder: &Path, note: &mut Note) -> Before {
    // Claude can answer by writing the file itself, and then only the file says when. A note from before Dogear wrote
    // this down has no moves, and its file may have been written much later.
    if note.moved.last().is_some_and(|last| last.to != note.status) {
        note.moved.push(Moved { to: note.status, at: written(folder) });
    }
    (note.status, note.still_wrong.len())
}

/// Call it after the change.
pub fn after((status, tries): Before, note: &mut Note) {
    if note.status == status {
        return;
    }
    let taken_back = note.still_wrong.len() < tries || (status, note.status) == (Status::Fixed, Status::Check);
    if !taken_back {
        note.moved.push(Moved { to: note.status, at: Local::now().to_rfc3339() });
    } else if note.moved.last().is_some_and(|last| last.to == status) {
        note.moved.pop();
    }
}

/// When the note was last written.
pub fn written(folder: &Path) -> String {
    let written = fs::metadata(folder.join("note.json")).and_then(|file| file.modified());
    written.map_or_else(|_| Local::now(), DateTime::<Local>::from).to_rfc3339()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::store::{Listed, Store};

    fn made() -> (tempfile::TempDir, Store, Listed) {
        let folder = tempfile::tempdir().unwrap();
        let store = Store::new(folder.path().to_path_buf());
        let made = store.create("Town", &Note { text: "Too dark".into(), ..Note::default() }, Local::now()).unwrap();
        (folder, store, made)
    }

    fn moves(store: &Store, id: &str) -> Vec<Status> {
        store.one("Town", id).unwrap().note.moved.iter().map(|it| it.to).collect()
    }

    #[test]
    fn each_move_is_written_down_and_taken_back() {
        let (_folder, store, made) = made();
        assert!(moves(&store, &made.id).is_empty());
        store.give("Town", &made.id).unwrap();
        // Copied again, it hasn't moved.
        store.give("Town", &made.id).unwrap();
        store.change("Town", &made.id, |note| (note.status, note.fix) = (Status::Check, "A lamp".into())).unwrap();
        store.send_back("Town", &made.id, "Still dark").unwrap();
        assert_eq!(moves(&store, &made.id), [Status::Claude, Status::Check, Status::Claude]);
        store.check_again("Town", &made.id).unwrap();
        assert_eq!(moves(&store, &made.id), [Status::Claude, Status::Check]);
        store.close("Town", &made.id).unwrap();
        assert_eq!(moves(&store, &made.id), [Status::Claude, Status::Check, Status::Fixed]);
        store.check_again("Town", &made.id).unwrap();
        assert_eq!(moves(&store, &made.id), [Status::Claude, Status::Check]);
    }

    #[test]
    fn an_answer_written_by_hand_counts_from_when_it_was_written() {
        let (_folder, store, made) = made();
        store.give("Town", &made.id).unwrap();
        let path = made.folder.join("note.json");
        let text = fs::read_to_string(&path).unwrap();
        fs::write(&path, text.replacen(r#""status": "claude""#, r#""status": "check""#, 1)).unwrap();
        let answered = std::time::SystemTime::now() - std::time::Duration::from_secs(600);
        fs::File::options().write(true).open(&path).unwrap().set_modified(answered).unwrap();
        store.close("Town", &made.id).unwrap();
        let note = store.one("Town", &made.id).unwrap().note;
        assert_eq!(moves(&store, &made.id), [Status::Claude, Status::Check, Status::Fixed]);
        let at = |index: usize| DateTime::parse_from_rfc3339(&note.moved[index].at).unwrap();
        assert!((at(2) - at(1)).num_seconds() >= 600);
    }

    #[test]
    fn an_older_note_starts_with_its_next_move() {
        let (_folder, store, made) = made();
        store.change("Town", &made.id, |note| note.status = Status::Check).unwrap();
        store.change("Town", &made.id, |note| note.moved.clear()).unwrap();
        store.close("Town", &made.id).unwrap();
        assert_eq!(moves(&store, &made.id), [Status::Fixed]);
    }
}
