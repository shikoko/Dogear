//! Fixed notes that go by themselves. Nothing here goes to the Recycle Bin: the folders are deleted instead.

use super::*;
use crate::error::Error;
use crate::plan_answers::Verdict;

struct Town {
    folder: tempfile::TempDir,
    store: Store,
}

impl Town {
    fn new() -> Self {
        let folder = tempfile::tempdir().unwrap();
        Self { store: Store::new(folder.path().to_path_buf()), folder }
    }

    /// A note that waits for you to check its fix.
    fn note(&self, text: &str) -> String {
        let now = Local::now();
        let note = Note { text: text.into(), at: now.to_rfc3339(), ..Note::default() };
        let id = self.store.create("Town", &note, now).unwrap().id;
        self.store.change("Town", &id, |note| (note.status, note.fix) = (Status::Check, "Moved it".into())).unwrap();
        id
    }

    fn fixed(&self, text: &str) -> String {
        let id = self.note(text);
        self.store.close("Town", &id).unwrap();
        id
    }

    /// Which notes are left after this many days.
    fn after(&self, days: i64) -> Vec<String> {
        let _ =
            self.store.clear_old_notes(Local::now() + TimeDelta::days(days), |folder| Ok(fs::remove_dir_all(folder)?));
        self.left()
    }

    fn left(&self) -> Vec<String> {
        let mut left: Vec<_> = self.store.list().into_iter().map(|it| it.note.text).collect();
        left.sort();
        left
    }
}

#[test]
fn a_fixed_note_goes_after_30_days_and_still_counts() {
    let town = Town::new();
    town.fixed("The bench");
    town.note("The lamp");
    let counted = town.store.fixed().unwrap();
    assert_eq!(town.after(29), ["The bench", "The lamp"]);
    // One that isn't fixed stays, however old it is.
    assert_eq!(town.after(400), ["The lamp"]);
    assert_eq!((counted.len(), town.store.fixed().unwrap()), (1, counted));
}

#[test]
fn a_note_you_took_back_stays_and_its_30_days_start_again() {
    let town = Town::new();
    let [again, back] = ["Again", "Back"].map(|text| town.fixed(text));
    town.store.check_again("Town", &again).unwrap();
    town.store.check_again("Town", &back).unwrap();
    town.store.send_back("Town", &back, "Still there").unwrap();
    assert_eq!(town.after(31), ["Again", "Back"]);
    let day = Local::now() + TimeDelta::days(20);
    town.store.close("Town", &again).unwrap();
    town.store.change("Town", &again, |note| note.fixed_at = day.to_rfc3339()).unwrap();
    assert_eq!(town.after(49), ["Again", "Back"]);
    assert_eq!(town.after(51), ["Back"]);
}

#[test]
fn the_30_days_start_now_for_a_note_from_an_older_version() {
    let town = Town::new();
    let id = town.note("The bench");
    town.store.change("Town", &id, |note| note.status = Status::Fixed).unwrap();
    let now = Local::now();
    assert_eq!(town.after(0), ["The bench"]);
    let since = DateTime::parse_from_rfc3339(&town.store.one("Town", &id).unwrap().note.fixed_at).unwrap();
    assert!(since >= now);
    assert_eq!(town.after(29), ["The bench"]);
    assert!(town.after(31).is_empty());
}

#[test]
fn nothing_goes_while_it_cant_be_counted() {
    let town = Town::new();
    let id = town.fixed("The bench");
    let kept = town.folder.path().join(".fixed.json");
    let good = fs::read_to_string(&kept).unwrap();
    fs::write(&kept, "[{").unwrap();
    assert_eq!(town.after(31), ["The bench"]);
    assert_eq!(fs::read_to_string(&kept).unwrap(), "[{");
    fs::write(&kept, good).unwrap();
    // The statistics tell notes apart by when they were made, so they leave out one that doesn't say.
    town.store.change("Town", &id, |note| note.at.clear()).unwrap();
    assert_eq!(town.after(31), ["The bench"]);
}

#[test]
fn one_that_cant_be_moved_stays_and_the_others_go() {
    let town = Town::new();
    for text in ["The bench", "The lamp"] {
        town.fixed(text);
    }
    let later = Local::now() + TimeDelta::days(31);
    let stuck = |folder: &Path| {
        if folder.to_string_lossy().contains("bench") {
            Err(Error::said("It's open"))
        } else {
            Ok(fs::remove_dir_all(folder)?)
        }
    };
    town.store.clear_old_notes(later, stuck).unwrap();
    assert_eq!(town.left(), ["The bench"]);
}

#[test]
fn a_step_keeps_the_answer_it_had_from_its_note() {
    let town = Town::new();
    let [bench, lamp, dog] = ["The bench", "The lamp", "The dog"].map(|text| town.note(text));
    let text = format!(
        "Branch: rain\n\n- Look [id: look] [note: {bench}, {lamp}]\n- The dog [id: dog] [note: {dog}]\n- Walk\n"
    );
    town.store.add_plan("Town", &text, Local::now()).unwrap();
    // One is answered at its step, and the others where the notes are.
    town.store.answer_step("Town", "rain", "dog", Some((Verdict::Done, "")), true).unwrap();
    for id in [&bench, &lamp] {
        town.store.close("Town", id).unwrap();
    }
    let plan = || town.store.plan("Town", "rain").unwrap();
    let before = plan();
    assert_eq!(before.answers.len(), 3);
    let used = |file: &Path| fs::metadata(file).unwrap().modified().unwrap();
    let kept = before.file.with_extension("json");
    let at = used(&kept);

    assert!(town.after(31).is_empty());
    let after = plan();
    assert_eq!((&after.answers, &after.on, used(&kept)), (&before.answers, &before.on, at));
    // The agent can send the plan again as it was. A note that was never there is still a mistake.
    assert_eq!(town.store.check_plan("Town", &text), []);
    assert_eq!(town.store.check_plan("Town", &format!("{text}- Sit [note: chair]\n")).len(), 1);
    assert_eq!(town.store.check_plan("Town", &text.replace("rain", "snow")).len(), 3);
    town.store.add_plan("Town", &text, Local::now()).unwrap();
    assert_eq!(plan().answers, before.answers);
}
