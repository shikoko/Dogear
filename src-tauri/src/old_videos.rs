//! Videos take the most room, and aren't needed for long once a note is fixed. They stay for a
//! while, so that a note marked fixed by mistake can be checked again with everything in it.

use chrono::{DateTime, Local, TimeDelta};

use crate::capture::lock;
use crate::error::Result;
use crate::fix_files::is_here;
use crate::note::{Note, Status};
use crate::save::STILL_WRONG;
use crate::store::{Store, bin, read, write};

const KEEP: TimeDelta = TimeDelta::days(7);

fn has_videos(note: &Note) -> bool {
    !note.clip.is_empty()
        || !note.fix_video.is_empty()
        || note.still_wrong.iter().any(|again| !again.fix_video.is_empty() || !again.clip.is_empty())
}

impl Store {
    /// Moves the videos of notes that were fixed a week ago to the Recycle Bin: yours and Claude's.
    /// True if there were any.
    pub fn bin_old_videos(&self, now: DateTime<Local>) -> bool {
        let mut any = false;
        for listed in self.list() {
            if listed.note.status == Status::Fixed && has_videos(&listed.note) {
                // If they can't be moved, they stay, and it's tried again later.
                any |= self.bin_videos_if_old(&listed.project, &listed.id, now).unwrap_or(false);
            }
        }
        any
    }

    fn bin_videos_if_old(&self, project: &str, id: &str, now: DateTime<Local>) -> Result<bool> {
        // Held to the end: you may be asking to check it again.
        let _one = lock(&self.changing);
        let folder = self.folder(project, id)?;
        let mut note = read(&folder)?;
        if note.status != Status::Fixed {
            return Ok(false);
        }
        let Ok(fixed_at) = DateTime::parse_from_rfc3339(&note.fixed_at) else {
            // An older version of Dogear didn't say when, so the week starts now.
            note.fixed_at = now.to_rfc3339();
            write(&folder, &note)?;
            return Ok(false);
        };
        if now.signed_duration_since(fixed_at) < KEEP {
            return Ok(false);
        }
        let mut videos = vec!["clip.mp4", "frames"];
        let tried = note.still_wrong.iter().flat_map(|again| [again.fix_video.as_str(), again.clip.as_str()]);
        // Claude can write these names.
        let ours = |name: &&str| (name.starts_with("fix") || name.starts_with(STILL_WRONG)) && is_here(&folder, name);
        videos.extend(tried.chain([note.fix_video.as_str()]).filter(ours));
        for name in videos {
            if folder.join(name).exists() {
                bin(&folder.join(name))?;
            }
        }
        note.clip.clear();
        note.frames.clear();
        note.fix_video.clear();
        for again in &mut note.still_wrong {
            again.fix_video.clear();
            again.clip.clear();
        }
        write(&folder, &note)?;
        Ok(true)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A note with a clip that isn't on the disk, so that a test puts nothing in the Recycle Bin.
    fn with_a_clip() -> (tempfile::TempDir, Store, String) {
        let folder = tempfile::tempdir().unwrap();
        let store = Store::new(folder.path().to_path_buf());
        let note = Note { text: "Hi".into(), clip: "clip.mp4".into(), ..Note::default() };
        let id = store.create("A", &note, Local::now()).unwrap().id;
        (folder, store, id)
    }

    fn clip(store: &Store) -> String {
        store.list().remove(0).note.clip
    }

    #[test]
    fn a_fixed_note_keeps_its_videos_for_a_week() {
        let (_folder, store, id) = with_a_clip();
        store.close("A", &id).unwrap();
        assert!(!store.bin_old_videos(Local::now() + TimeDelta::days(6)));
        assert_eq!(clip(&store), "clip.mp4");
        assert!(store.bin_old_videos(Local::now() + TimeDelta::days(8)));
        assert_eq!(clip(&store), "");
        // It can still be checked again, without them.
        store.check_again("A", &id).unwrap();
        assert_eq!(store.list().remove(0).note.status, Status::Check);
    }

    #[test]
    fn a_note_that_isnt_fixed_any_more_keeps_them() {
        let (_folder, store, id) = with_a_clip();
        store.close("A", &id).unwrap();
        store.check_again("A", &id).unwrap();
        assert!(!store.bin_old_videos(Local::now() + TimeDelta::days(8)));
        store.close("A", &id).unwrap();
        store.send_back("A", &id, "Not yet").unwrap();
        assert!(!store.bin_old_videos(Local::now() + TimeDelta::days(8)));
        assert_eq!((clip(&store), store.list().remove(0).note.fixed_at), ("clip.mp4".into(), String::new()));
    }

    #[test]
    fn the_week_starts_now_for_a_note_from_an_older_version() {
        let (_folder, store, id) = with_a_clip();
        store.change("A", &id, |note| note.status = Status::Fixed).unwrap();
        assert!(!store.bin_old_videos(Local::now()));
        assert!(!store.bin_old_videos(Local::now() + TimeDelta::days(6)));
        assert!(store.bin_old_videos(Local::now() + TimeDelta::days(8)));
    }
}
