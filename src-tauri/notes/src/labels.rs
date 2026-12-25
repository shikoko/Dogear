//! What a note is about, in two words: its kind, which is one of a few that are always the same, and a part of the app,
//! which is one of the project's own. An AI gives both when it looks at a note (mcp/labels.rs), and you can change them.
//! A part is only a word in the notes that have it, so there's no list to keep up to date.

use crate::error::{Error, Result};
use crate::store::{Store, folders, read};

/// Every kind there is, in the order you choose from. The notebook has a picture for each (labels.ts).
pub const KINDS: [&str; 8] = ["look", "movement", "behaviour", "speed", "crash", "sound", "text", "idea"];

/// A part is a word or two. A project with more of them than this has some that mean the same.
const LONGEST: usize = 30;
pub const MOST: usize = 30;

/// The same word, however it's written: "Street lamp" and "street-lamps".
pub fn same(one: &str, other: &str) -> bool {
    plain(one) == plain(other)
}

fn plain(word: &str) -> String {
    let words = word.split(|c: char| !c.is_alphanumeric()).map(str::to_lowercase);
    words.map(|word| word.trim_end_matches('s').to_string()).collect()
}

/// In one line, and with a capital, so that they all look alike.
pub fn tidy(part: &str) -> Result<String> {
    let part = part.split_whitespace().collect::<Vec<_>>().join(" ");
    if part.chars().count() > LONGEST {
        return Err(Error::said(format!("\"{part}\" is too long. A part of an app is a word or two.")));
    }
    let mut letters = part.chars();
    Ok(letters.next().map_or_else(String::new, |first| first.to_uppercase().chain(letters).collect()))
}

/// Each part that notes have once, the most used first.
pub fn parts_in(notes: impl Iterator<Item = String>) -> Vec<String> {
    let mut all: Vec<(String, usize)> = Vec::new();
    for part in notes.filter(|part| !part.is_empty()) {
        match all.iter_mut().find(|(known, _)| same(known, &part)) {
            Some((_, count)) => *count += 1,
            None => all.push((part, 1)),
        }
    }
    all.sort_by(|(a, more), (b, less)| less.cmp(more).then_with(|| a.cmp(b)));
    all.into_iter().map(|(part, _)| part).collect()
}

impl Store {
    /// The parts that a project's notes have, the most used first.
    pub fn parts(&self, project: &str) -> Vec<String> {
        let notes = folders(&self.root().join(project)).into_iter().filter_map(|(_, folder)| read(&folder).ok());
        parts_in(notes.map(|note| note.part))
    }

    /// The word the project already has for this part, or this one.
    fn known_part(&self, project: &str, part: &str) -> Result<String> {
        let part = tidy(part)?;
        Ok(self.parts(project).into_iter().find(|it| same(it, &part)).unwrap_or(part))
    }

    /// You chose these, so an AI doesn't change them any more. With neither, it's up to the AI again.
    pub fn label(&self, project: &str, id: &str, kind: &str, part: &str) -> Result<()> {
        if !kind.is_empty() && !KINDS.contains(&kind) {
            return Err(Error::said(format!("There's no kind called \"{kind}\".")));
        }
        let part = self.known_part(project, part)?;
        self.change(project, id, |note| {
            note.your_labels = !kind.is_empty() || !part.is_empty();
            (note.kind, note.part) = (kind.into(), part);
        })?;
        Ok(())
    }

    /// An AI chose them. False if you've chosen the note's labels yourself: those stay.
    pub(crate) fn label_for_you(&self, project: &str, id: &str, kind: &str, part: &str) -> Result<bool> {
        let mut yours = false;
        self.change(project, id, |note| {
            yours = note.your_labels;
            if !yours {
                (note.kind, note.part) = (kind.into(), part.into());
            }
        })?;
        Ok(!yours)
    }

    /// Calls a part something else in every note of the project. With the name of another part, they become one.
    pub fn rename_part(&self, project: &str, from: &str, to: &str) -> Result<()> {
        let to = tidy(to)?;
        if to.is_empty() {
            return Err(Error::said("Give it a name."));
        }
        // The same word written in another way is only that.
        let to = if same(from, &to) { to } else { self.known_part(project, &to)? };
        for (id, folder) in folders(&self.root().join(project)) {
            if read(&folder).is_ok_and(|note| !note.part.is_empty() && same(&note.part, from)) {
                self.change(project, &id, |note| note.part.clone_from(&to))?;
            }
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::note::Note;
    use chrono::Local;

    fn noted(parts: &[&str]) -> (tempfile::TempDir, Store, Vec<String>) {
        let folder = tempfile::tempdir().unwrap();
        let store = Store::new(folder.path().to_path_buf());
        let make = |part: &&str| {
            let note = Note { text: "Odd".into(), part: (*part).into(), ..Note::default() };
            store.create("Town", &note, Local::now()).unwrap().id
        };
        let ids = parts.iter().map(make).collect();
        (folder, store, ids)
    }

    #[test]
    fn one_part_has_one_name() {
        assert!(same("Street lamp", "street-lamps") && same("Passers-by", "passer by") && !same("Lamps", "Lampshade"));
        let (_folder, store, ids) = noted(&["Bag", "Lamps", "Lamps", ""]);
        assert_eq!(store.parts("Town"), ["Lamps", "Bag"]);
        store.label("Town", &ids[3], "look", " lamp ").unwrap();
        let note = store.one("Town", &ids[3]).unwrap().note;
        assert_eq!((note.kind.as_str(), note.part.as_str(), note.your_labels), ("look", "Lamps", true));
        store.label("Town", &ids[3], "", "old  well").unwrap();
        assert_eq!(store.parts("Town"), ["Lamps", "Bag", "Old well"]);
        assert!(store.parts("Nowhere").is_empty());
    }

    #[test]
    fn what_you_chose_stays() {
        let (_folder, store, ids) = noted(&["", ""]);
        assert!(store.label_for_you("Town", &ids[0], "speed", "Lamps").unwrap());
        assert!(store.label_for_you("Town", &ids[0], "look", "Lamps").unwrap());
        store.label("Town", &ids[0], "crash", "Bag").unwrap();
        assert!(!store.label_for_you("Town", &ids[0], "look", "Lamps").unwrap());
        assert_eq!(store.one("Town", &ids[0]).unwrap().note.kind, "crash");
        // With no labels, it's up to the AI again.
        store.label("Town", &ids[0], "", "").unwrap();
        assert!(store.label_for_you("Town", &ids[0], "look", "Lamps").unwrap());
        assert!(store.label("Town", &ids[0], "ugly", "").is_err());
        assert!(store.label("Town", &ids[0], "", "The part of the town with the most lamps in it").is_err());
    }

    #[test]
    fn a_part_can_be_renamed_or_joined_with_another() {
        let (_folder, store, _) = noted(&["Lamps", "Lamps", "Lights", "Bag"]);
        store.rename_part("Town", "Lights", "lamp").unwrap();
        assert_eq!(store.parts("Town"), ["Lamps", "Bag"]);
        store.rename_part("Town", "Lamps", "Lamp").unwrap();
        store.rename_part("Town", "Bag", "pockets").unwrap();
        assert_eq!(store.parts("Town"), ["Lamp", "Pockets"]);
        assert!(store.rename_part("Town", "Lamp", " ").is_err());
    }
}
