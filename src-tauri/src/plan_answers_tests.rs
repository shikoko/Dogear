//! Your answers, after the agent wrote the plan in another way.

use super::*;
use crate::plan;
use crate::plans::Wrong;
use crate::store::Store;
use chrono::Local;

struct Town {
    _folder: tempfile::TempDir,
    store: Store,
}

impl Town {
    /// With this plan, as it was sent.
    fn new(plan: &str) -> Self {
        let folder = tempfile::tempdir().unwrap();
        let town = Self { store: Store::new(folder.path().to_path_buf()), _folder: folder };
        town.send(plan);
        town
    }

    fn send(&self, steps: &str) {
        let made = self.store.add_plan("Town", &format!("Branch: rain\n\n{steps}\n"), Local::now()).unwrap();
        assert_eq!(made.name, "rain");
    }

    fn answer(&self, key: &str, verdict: Verdict, text: &str) {
        self.store.answer_step("Town", "rain", key, Some((verdict, text)), true).unwrap();
    }

    /// A note that waits for you to check its fix.
    fn note(&self, text: &str) -> String {
        let note = Note { text: text.into(), ..Note::default() };
        let id = self.store.create("Town", &note, Local::now()).unwrap().id;
        self.store.change("Town", &id, |note| (note.status, note.fix) = (Status::Check, "Moved it".into())).unwrap();
        id
    }

    fn status(&self, id: &str) -> Status {
        self.store.one("Town", id).unwrap().note.status
    }

    /// Each step as "key: what you said". A "?" is one to test, with what you said the last time.
    fn steps(&self) -> Vec<String> {
        let plan = self.store.plan("Town", "rain").unwrap();
        let said = |answer: &Answer| format!("{:?} {}", answer.verdict, answer.text).trim().to_string();
        let step = |step: &Step| {
            let now = plan.answers.get(&step.key).map(said);
            let now = now.unwrap_or_else(|| format!("? {}", plan.before.get(&step.key).map(said).unwrap_or_default()));
            format!("{}: {}", step.key, now.trim())
        };
        plan.plan.steps().map(step).collect()
    }
}

#[test]
fn a_step_with_an_id_keeps_its_answer_in_other_words() {
    let town = Town::new("- The lamps come on [id: lamps]\n- Look");
    town.answer("lamps", Verdict::Wrong, "One is dark");
    town.send("- Look\n- All the lamps come on, one by one: `go 1` [id: lamps]\n  See: Light");
    assert_eq!(town.steps(), ["look: ?", "lamps: Wrong One is dark"]);
    town.send("- Look\n- They come on [id: lamps] [again: brighter]");
    assert_eq!(town.steps(), ["look: ?", "lamps: ? Wrong One is dark"]);
}

#[test]
fn a_step_that_was_there_before_can_get_an_id() {
    let town = Town::new("- Pull\n- The lamps come on\n- Look");
    town.answer("pull", Verdict::Done, "");
    town.answer("the lamps come on", Verdict::Done, "All of them");
    town.store.told_results("Town", "rain", &[]).unwrap();
    // First only the ids, and other words after that. Nothing was answered in between.
    town.send("- Pull [id: pull]\n- The lamps come on [id: lamps]\n- Look [id: look]");
    assert_eq!(town.steps(), ["pull: Done", "lamps: Done All of them", "look: ?"]);
    town.send("- Pull and build [id: pull]\n- Lamps, everywhere [id: lamps]\n- Look around [id: look]");
    assert_eq!(town.steps(), ["pull: Done", "lamps: Done All of them", "look: ?"]);
    assert!(town.store.plan("Town", "rain").unwrap().answers["lamps"].told);
    // Without the id again, it's found by the words it had with it.
    town.send("- Pull and build\n- The lamps come on\n- Look");
    assert_eq!(town.steps(), ["pull and build: ?", "the lamps come on: Done All of them", "look: ?"]);
}

#[test]
fn the_old_words_can_be_the_id() {
    let town = Town::new("- The lamps come on\n- `Go Home`");
    town.answer("the lamps come on", Verdict::Done, "");
    town.answer("Go Home", Verdict::Done, "");
    town.send("- Look at the lamps [id: The lamps come on]\n- The door opens: `Go Home` [id: Go Home]");
    assert_eq!(town.steps(), ["the lamps come on: Done", "go home: Done"]);
}

#[test]
fn an_answer_that_was_taken_back_stays_that_way() {
    let town = Town::new("- The lamps come on");
    town.answer("the lamps come on", Verdict::Done, "");
    town.send("- The lamps come on [id: lamps]");
    town.store.answer_step("Town", "rain", "lamps", None, true).unwrap();
    assert_eq!(town.steps(), ["lamps: ?"]);
    town.send("- The lamps come on");
    assert_eq!(town.steps(), ["the lamps come on: ?"]);
}

#[test]
fn a_second_note_leaves_the_first_ones_answer() {
    for (first, id) in
        [(true, ""), (false, ""), (true, " [id: walk to the bakery]"), (false, " [id: Walk to the bakery]")]
    {
        let town = Town::new("- Pull");
        let (bench, lamp) = (town.note("The bench"), town.note("The lamp"));
        town.send(&format!("- Walk to the bakery [note: {bench}]{id}"));
        town.answer("walk to the bakery", Verdict::Done, "All fine");
        let notes = if first { [&bench, &lamp] } else { [&lamp, &bench] };
        town.send(&format!("- Walk to the bakery [note: {}, {}]{id}", notes[0], notes[1]));
        let key = |note: &str| format!("walk to the bakery [{note}]");
        let (ticked, open) = (format!("{}: Done All fine", key(&bench)), format!("{}: ?", key(&lamp)));
        assert_eq!(town.steps(), if first { [ticked.clone(), open] } else { [open, ticked.clone()] });
        assert_eq!((town.status(&bench), town.status(&lamp)), (Status::Fixed, Status::Check));

        town.answer(&key(&lamp), Verdict::Wrong, "Too dark");
        assert_eq!((town.status(&bench), town.status(&lamp)), (Status::Fixed, Status::Claude));
        // In other words, and then for one note again.
        town.send(&format!("- Go to the baker [id: walk to the bakery] [note: {}, {}]", notes[0], notes[1]));
        assert!(town.steps().contains(&ticked) && town.steps().contains(&format!("{}: Wrong Too dark", key(&lamp))));
        town.send(&format!("- Walk to the bakery [note: {lamp}]"));
        assert_eq!(town.steps(), ["walk to the bakery: Wrong Too dark"]);
    }
}

#[test]
fn what_was_wrong_goes_with_the_note_you_made_there() {
    let town = Town::new("- Walk to the bakery\n- Look");
    let say = Note { text: "It's shut".into(), ..Note::default() };
    let made = town.store.wrong_at("Town", "rain", "walk to the bakery", &say, Local::now()).unwrap();
    let Wrong::New(made) = made else { panic!("there was no note to send back") };
    let lamp = town.note("The lamp");
    town.send(&format!("- Walk to the bakery [note: {lamp}, {}] [id: bakery]\n- Look", made.id));
    assert_eq!(town.steps()[..2], [format!("bakery [{lamp}]: ?"), format!("bakery [{}]: Wrong It's shut", made.id)]);
    // The note still says which step it's about, as it was then.
    let plan = town.store.plan("Town", "rain").unwrap();
    assert_eq!(plan.step("walk to the bakery").unwrap().note, made.id);
    let results = town.store.results("Town", Some("rain")).unwrap();
    assert!(!results.text.contains("Also noted"), "{}", results.text);
}

#[test]
fn a_tick_from_before_there_was_a_note_doesnt_close_one() {
    let town = Town::new("- Walk to the bakery");
    town.answer("walk to the bakery", Verdict::Done, "");
    let (bench, lamp) = (town.note("The bench"), town.note("The lamp"));
    town.send(&format!("- Walk to the bakery [note: {bench}, {lamp}]"));
    let key = |note: &str| format!("walk to the bakery [{note}]");
    assert_eq!(town.steps(), [format!("{}: ? Done", key(&bench)), format!("{}: ?", key(&lamp))]);
    town.answer(&key(&lamp), Verdict::Done, "");
    assert_eq!(town.steps(), [format!("{}: ? Done", key(&bench)), format!("{}: Done", key(&lamp))]);
    assert_eq!((town.status(&bench), town.status(&lamp)), (Status::Check, Status::Fixed));
}

#[test]
fn an_answer_only_goes_to_a_step_that_can_be_it() {
    let read = |text: &str| -> Answers { serde_json::from_str(text).unwrap() };
    let mut said = read(r#"{ "on": "look", "steps": { "look": { "verdict": "done" } }, "kept": 1 }"#);
    // Another step has that key now.
    assert!(!said.follow(&plan::read("- Walk [id: lamps]\n- Look\n- Look [id: b]"), |_| None));
    assert!(said.steps.contains_key("look"));
    assert!(said.follow(&plan::read("- Walk [id: lamps]\n- Look [id: b]"), |_| None));
    assert_eq!((said.on.as_str(), said.steps.keys().next().unwrap().as_str()), ("b", "b"));
    let kept = serde_json::to_string(&said).unwrap();
    assert!(kept.contains(r#""was":{"look":"b"}"#) && kept.contains(r#""kept":1"#), "{kept}");
}

/// A long plan from before there were ids, with every kind of step in it.
#[test]
fn a_saved_plan_loses_nothing() {
    let town = Town::new("- Pull");
    let notes: Vec<_> = (0..12).map(|at| town.note(&format!("Number {at}"))).collect();
    let mut plan = String::from("## Walk\n");
    for at in 0..90 {
        plan += &match at % 6 {
            0 => format!("- Look: `go {at}`\n"),
            1 => format!("- Press [E] at the well {at}: `go 1`, `go 2`\n  Menu: Tools > Well\n  See: Water\n"),
            2 => format!("- Run Tools > Town > Number {at}. After a minute it rains\n"),
            3 if at < 36 => format!("- Walk to {at} [note: {}, {}]\n", notes[at / 6], notes[at / 6 + 6]),
            3 => format!("- `Command {at}`\n"),
            4 => format!("- Number {at} works as `it` should. Then tell me it's done\n"),
            _ => format!("- **Look** at [number](a) {at} [again: it's new]\n"),
        };
    }
    plan += "## Questions\n- Is it too dark?\n- Is it too loud?\n";
    town.send(&plan);
    let keys: Vec<_> = town.store.plan("Town", "rain").unwrap().plan.steps().map(|step| step.key.clone()).collect();
    for (at, key) in keys.iter().enumerate().filter(|(at, _)| at % 7 != 0) {
        let verdict = [Verdict::Done, Verdict::Wrong][usize::from(at % 5 == 0)];
        town.answer(key, verdict, &format!("Said {at}"));
    }
    let said = |town: &Town| -> Vec<String> {
        town.steps().iter().map(|step| step.rsplit_once(": ").unwrap().1.to_string()).collect()
    };
    let before = said(&town);
    assert!(before.len() > 100 && before.iter().filter(|said| *said == "?").count() < 20, "{before:#?}");
    // The same plan again changes nothing in the file with the answers.
    let kept = town.store.plan("Town", "rain").unwrap().file.with_extension("json");
    let written = fs::read_to_string(&kept).unwrap();
    town.send(&plan);
    assert_eq!((said(&town), fs::read_to_string(&kept).unwrap()), (before.clone(), written));

    // Every step gets an id, and after that, every one gets other words.
    let mut at = 0;
    let mut with = |plan: &str, change: &dyn Fn(&str) -> String| -> String {
        at = 0;
        let line = |line: &str| match line.strip_prefix("- ") {
            Some(words) => {
                at += 1;
                format!("- {} [id: s{at}]\n", change(words))
            }
            None => format!("{line}\n"),
        };
        plan.lines().map(line).collect()
    };
    town.send(&with(&plan, &|words| words.to_string()));
    assert_eq!(said(&town), before);
    town.send(&with(&plan, &|words| format!("Now {words}")));
    assert_eq!(said(&town), before);
}
