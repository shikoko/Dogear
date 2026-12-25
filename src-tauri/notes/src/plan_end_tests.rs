use super::*;
use crate::note::{Note, Status};
use crate::plan_answers::Verdict;
use chrono::Local;

const PLAN: &str = "# Rain\nBranch: rain\n\n- Pull [id: pull]\n- Build [id: build]\n- The bench [id: bench]\n";

struct Town {
    store: Store,
    _folder: tempfile::TempDir,
}

impl Town {
    /// The first step is done, and then you ended the plan.
    fn new(plan: &str) -> Self {
        let folder = tempfile::tempdir().unwrap();
        let town = Self { store: Store::new(folder.path().to_path_buf()), _folder: folder };
        town.send(plan);
        town.answer("pull", Verdict::Done, "");
        town.end(true);
        town
    }

    fn send(&self, plan: &str) {
        self.store.add_plan("Town", plan, Local::now()).unwrap();
    }

    fn answer(&self, key: &str, verdict: Verdict, text: &str) {
        self.store.answer_step("Town", "rain", key, Some((verdict, text)), true).unwrap();
    }

    fn end(&self, end: bool) {
        self.store.end_plan("Town", "rain", end).unwrap();
    }

    fn plan(&self) -> ListedPlan {
        self.store.plan("Town", "rain").unwrap()
    }

    /// Whether it's over, the step you're on, and whether it's the one to test.
    fn now(&self) -> (bool, String, bool) {
        let plan = self.plan();
        assert_eq!(plan.is_live(), self.store.live_plan(Some("Town")).is_some());
        (plan.ended, plan.on.clone(), plan.is_live())
    }
}

fn over() -> (bool, String, bool) {
    (true, String::new(), false)
}

fn at(step: &str) -> (bool, String, bool) {
    (false, step.into(), true)
}

#[test]
fn a_plan_ends_with_steps_left_and_can_go_on() {
    let town = Town::new(PLAN);
    assert_eq!(town.now(), over());
    // You can look back, and change what you said.
    town.store.go_to_step("Town", "rain", "pull").unwrap();
    assert_eq!(town.now(), (true, "pull".into(), false));
    town.store.answer_step("Town", "rain", "pull", None, false).unwrap();
    assert!(town.plan().ended);
    town.answer("pull", Verdict::Done, "");
    town.end(false);
    assert_eq!(town.now(), at("build"));
    assert_eq!(town.plan().answers.len(), 1);
}

#[test]
fn only_something_new_to_test_brings_it_back() {
    let town = Town::new(PLAN);
    for same in [PLAN.replace("Branch: rain", "Branch: rain\nVersion: 2"), PLAN.replace("- Build", "- Build it")] {
        town.send(&same);
        assert_eq!(town.now(), over(), "{same}");
    }
    let again = PLAN.replace("[id: pull]", "[id: pull] [again: it's faster]");
    town.send(&again);
    assert_eq!(town.now(), at("pull"));
    // It ended once. After that it's a plan like any other.
    town.answer("pull", Verdict::Done, "");
    assert_eq!(town.now(), at("build"));

    let town = Town::new(PLAN);
    town.send(&format!("{PLAN}- The lamp [id: lamp]\n"));
    assert!(!town.plan().ended);
    // A step you never did can be asked for again, too.
    let town = Town::new(PLAN);
    town.send(&PLAN.replace("[id: build]", "[id: build] [again: please do]"));
    assert_eq!(town.now(), at("build"));
}

#[test]
fn a_fix_for_a_note_in_it_doesnt_bring_it_back() {
    let town = Town::new(PLAN);
    town.end(false);
    let wrong = Note { text: "It's in the wall".into(), ..Note::default() };
    town.store.wrong_at("Town", "rain", "bench", &wrong, Local::now()).unwrap();
    town.end(true);
    let id = town.store.list().remove(0).id;
    town.store.change("Town", &id, |note| (note.status, note.fix) = (Status::Check, "Moved it".into())).unwrap();
    let plan = town.plan();
    assert!(plan.ended && plan.before.contains_key("bench"));
}

#[test]
fn the_agent_hears_that_it_ended() {
    let town = Town::new(&PLAN.replace("- Build", "- Stop: Tell me it's built"));
    let words = |town: &Town| town.store.results("Town", Some("rain")).unwrap().text;
    let said = words(&town);
    assert!(said.contains("\"Rain\" went, from Dogear.") && said.contains("I ended this plan"), "{said}");
    assert!(said.contains("- Not yet: The bench") && !said.contains("Tell me when I can go on"), "{said}");
    town.end(false);
    let said = words(&town);
    assert!(said.contains("went so far") && !said.contains("I ended") && said.contains("when I can go on"), "{said}");
    // With nothing left there's nothing to explain.
    town.end(true);
    for key in ["build", "bench"] {
        town.answer(key, Verdict::Done, "");
    }
    assert!(!words(&town).contains("I ended"));
}
