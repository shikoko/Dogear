use super::*;
use crate::plan::read;
use crate::store::Store;
use chrono::Local;

const PLAN: &str = "# Rain\nBranch: rain\n## Build\n- Make the town [id: town]\n  Run: npm run town\n  Ask: Did it get to the end?\n\
                    - If yes: Count the lamps [id: count]\n- **If no:** Build the houses [id: houses]\n  Ask: Is there a roof on each?\n\
                    - If no: Stop: Tell me which [id: which]\n## Walk\n- Look around [id: look]\n";

/// Every step as "key kind [asks] (only)".
fn steps(text: &str) -> Vec<String> {
    let only = |step: &Step| step.only.as_ref().map(|it| format!(" ({} {})", it.step, it.yes)).unwrap_or_default();
    let asks = |step: &Step| if step.asks.is_empty() { String::new() } else { format!(" [{}]", step.asks) };
    read(text).steps().map(|step| format!("{}: {}{}{}", step.key, step.text, asks(step), only(step))).collect()
}

#[test]
fn a_step_is_for_an_answer_to_the_last_one_that_asked() {
    assert_eq!(
        steps(PLAN),
        [
            "town: Make the town [Did it get to the end?]",
            "count: Count the lamps (town true)",
            "houses: Build the houses [Is there a roof on each?] (town false)",
            "which: Tell me which (houses false)",
            "look: Look around",
        ]
    );
    assert_eq!(read(PLAN).steps().nth(3).unwrap().kind, Kind::Stop);
}

#[test]
fn what_nothing_decides_is_a_step_like_the_others() {
    assert_eq!(
        steps(
            "- Pull\n- If no: Build it\n- Ask the baker\n  Ask: the time\n## Walk\n- If not: Look\n- If it rains: Run"
        ),
        [
            "pull: Pull",
            "if no: build it: If no: Build it",
            "ask the baker: Ask the baker",
            "if no: look: If no: Look",
            "if it rains: run: If it rains: Run",
        ]
    );
}

#[test]
fn a_step_that_checks_a_note_cant_ask_something_else() {
    // Yes or No would close the note.
    let plan = "- Look [note: 1 a]\n  Ask: Dark?\n- If yes: Light it";
    assert_eq!(steps(plan), ["look: Look", "if yes: light it: If yes: Light it"]);
    let mistakes = crate::plan_check::mistakes(&format!("# Rain\n\n{plan}"));
    assert!(mistakes[0].line == 4 && mistakes[0].words.starts_with("This step checks a note"), "{mistakes:?}");
}

struct Town {
    _folder: tempfile::TempDir,
    store: Store,
}

impl Town {
    fn new(plan: &str) -> Self {
        let folder = tempfile::tempdir().unwrap();
        let store = Store::new(folder.path().to_path_buf());
        store.add_plan("Town", plan, Local::now()).unwrap();
        Self { store, _folder: folder }
    }

    /// Answers a step, and gives the one that comes next, with its place.
    fn say(&self, key: &str, answer: Option<(Verdict, &str)>) -> String {
        self.store.answer_step("Town", "rain", key, answer, true).unwrap();
        let plan = self.store.plan("Town", "rain").unwrap();
        format!("{} {}", plan.on, plan.place(&plan.on))
    }

    fn done(&self, key: &str, text: &str) -> String {
        self.say(key, Some((Verdict::Done, text)))
    }

    fn results(&self) -> String {
        self.store.results("Town", Some("rain")).unwrap().text
    }
}

#[test]
fn only_the_steps_for_your_answer_come_next_and_count() {
    let town = Town::new(PLAN);
    // A plain Done says nothing about the question.
    town.done("town", "");
    assert!(town.results().contains("Build: not yet (1 step)."));
    assert_eq!(town.done("town", "Yes"), "count Step 2 of 3");
    assert_eq!(town.done("town", "No"), "houses Step 2 of 3");
    assert_eq!(town.done("houses", "no"), "which Step 3 of 4");
    assert_eq!(town.done("houses", "Yes"), "look Step 3 of 3");
    assert_eq!(town.done("look", ""), " Step 0 of 3");
    let results = town.results();
    for words in [
        "went, from Dogear",
        "- Done: Make the town\n  Did it get to the end? No.\n- Done: Build the houses\n  Is there a roof on each? Yes.\n",
        "Walk: all done (1 step).",
    ] {
        assert!(results.contains(words), "{words}\n\n{results}");
    }
    assert!(!results.contains("Count the lamps") && !results.contains("Tell me which"), "{results}");
    town.store.told_results("Town", "rain", &[]).unwrap();
    assert!(!town.store.plan("Town", "rain").unwrap().is_live());

    // Another answer brings the other steps, and what you said at the first ones is still there after.
    assert_eq!(town.done("town", "Yes"), "count Step 2 of 3");
    assert!(town.results().contains("- Not yet: Count the lamps"));
    assert_eq!(town.done("town", "No"), " Step 0 of 3");
    assert_eq!(town.say("town", None), "town Step 1 of 2");
    assert_eq!(town.say("town", Some((Verdict::Wrong, "It never starts"))), " Step 0 of 2");
    assert!(town.results().contains("- Wrong: Make the town\n  \"It never starts\""));
}

#[test]
fn a_step_you_were_at_that_isnt_needed_any_more_is_left() {
    let town = Town::new(PLAN);
    town.done("town", "No");
    town.store.go_to_step("Town", "rain", "houses").unwrap();
    town.store.answer_step("Town", "rain", "town", Some((Verdict::Done, "Yes")), false).unwrap();
    assert_eq!(town.store.plan("Town", "rain").unwrap().on, "count");
}

#[test]
fn a_step_that_asks_something_since_is_open_again() {
    let town = Town::new("# Rain\nBranch: rain\n- Make the town [id: town]\n- Look");
    town.done("town", "");
    town.store.add_plan("Town", PLAN, Local::now()).unwrap();
    let plan = town.store.plan("Town", "rain").unwrap();
    assert!(!plan.answers.contains_key("town") && plan.before.contains_key("town"));
}

#[test]
fn mistakes_say_how_to_write_it() {
    let lines = |text: &str| -> Vec<_> { crate::plan_check::mistakes(text).iter().map(|it| it.line).collect() };
    assert!(lines(PLAN).is_empty());
    assert_eq!(
        lines(
            "- If yes: Look\n- Only if it can't go on: build\n- If it rains, run\n- Walk\n  Ask: the time\n  Ask: Late?\n  Ask: Dark?\n\
             - Stop: If it broke, tell me\n  Ask: Did it?\n## Questions\n- If you could, would you?"
        ),
        [1, 2, 3, 5, 6, 7, 9]
    );
}
