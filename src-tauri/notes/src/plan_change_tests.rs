use chrono::Local;

use super::*;
use crate::note::Note;
use crate::plan_answers::Verdict;

const PLAN: &str = "# Rain\nBranch: feature/rain\nVersion: 0.4.12\n\n## Build\n- Pull and build [id: build]\n  Run: git pull\n\n\
                    ## The well\nIt's behind the bakery.\n\n- Draw water: `go well` [id: well]\n  See: It comes up full\n- The cat sits there\n\n\
                    ## Questions\n- Is it too dark? [id: dark]\n";

struct Town {
    _folder: tempfile::TempDir,
    store: Store,
}

impl Town {
    fn with(plan: &str) -> Self {
        let folder = tempfile::tempdir().unwrap();
        let store = Store::new(folder.path().to_path_buf());
        store.add_plan("Town", plan, Local::now()).unwrap();
        Self { _folder: folder, store }
    }

    fn plan(&self) -> ListedPlan {
        self.store.plans().remove(0)
    }

    fn text(&self) -> String {
        fs::read_to_string(self.plan().file).unwrap()
    }

    fn answer(&self, key: &str) {
        self.store.answer_step("Town", &self.plan().name, key, Some((Verdict::Done, "")), true).unwrap();
    }

    fn change(&self, changes: &[Change]) -> std::result::Result<Vec<Vec<String>>, String> {
        let changed = self.store.change_plan("Town", &self.plan().name, changes, true);
        changed.map(|(_, keys)| keys).map_err(|problem| problem.to_string())
    }

    /// What's wrong, when nothing is changed.
    fn refused(&self, changes: &[Change]) -> String {
        let before = self.text();
        let why = self.change(changes).unwrap_err();
        assert_eq!(self.text(), before);
        why
    }
}

fn change(action: Action) -> Change {
    let none = String::new;
    Change { action, id: none(), step: none(), after: none(), section: none(), version: none() }
}

fn replace(id: &str, step: &str) -> Change {
    Change { id: id.into(), step: step.into(), ..change(Action::Replace) }
}

fn add_after(after: &str, step: &str) -> Change {
    Change { after: after.into(), step: step.into(), ..change(Action::Add) }
}

fn add_to(section: &str, step: &str) -> Change {
    Change { section: section.into(), step: step.into(), ..change(Action::Add) }
}

fn remove(id: &str) -> Change {
    Change { id: id.into(), ..change(Action::Remove) }
}

fn version(version: &str) -> Change {
    Change { version: version.into(), ..change(Action::Version) }
}

#[test]
fn one_step_more_leaves_a_long_plan_and_its_answers_as_they_are() {
    let steps: Vec<_> =
        (1..=86).map(|at| format!("- Look at house {at} [id: house-{at}]\n  See: Its lamp\n")).collect();
    let town = Town::with(&format!("# Walk\nBranch: walk\n\n## Houses\n{}", steps.concat()));
    (1..=86).for_each(|at| town.answer(&format!("house-{at}")));
    let before = town.plan();
    let keys = town.change(&[add_after("house-40", "- Look at the well [id: well]\nSee: It's full")]).unwrap();
    assert_eq!(keys, [["well"]]);
    let after = town.plan();
    assert_eq!((after.plan.steps().count(), after.answers.len()), (87, 86));
    assert_eq!((after.answers, after.on.as_str()), (before.answers, "well"));
    let added =
        format!("{}- Look at the well [id: well]\nSee: It's full\n{}", steps[..40].concat(), steps[40..].concat());
    assert_eq!(town.text(), format!("# Walk\nBranch: walk\n\n## Houses\n{added}"));
}

#[test]
fn a_changed_step_keeps_its_answer_until_it_has_to_be_tested_again() {
    let town = Town::with(PLAN);
    ["build", "well", "the cat sits there"].into_iter().for_each(|key| town.answer(key));
    // Without its id, and one that never had any.
    town.change(&[
        replace("Well", "- Draw a lot of water\n  There: `go well`"),
        replace("the cat sits there", "* A cat"),
    ])
    .unwrap();
    assert!(town.text().contains(
        "\n\n- Draw a lot of water [id: well]\n  There: `go well`\n- A cat [id: the cat sits there]\n\n## Questions"
    ));
    assert_eq!(town.plan().answers.len(), 3);
    town.change(&[replace("well", "- Draw water [again: it was empty] [id: well]"), version("0.4.13")]).unwrap();
    let plan = town.plan();
    assert_eq!((plan.on.as_str(), plan.answers.len(), plan.before.len()), ("well", 2, 1));
    assert_eq!(plan.plan.version, "0.4.13");
    // Written in another way before it was tested, it still has to be.
    town.change(&[replace("[id: well]", "- Draw water\n  See: Fish")]).unwrap();
    assert!(town.text().contains("\n- Draw water [id: well] [again: it was empty]\n  See: Fish\n"), "{}", town.text());
    assert!(!town.plan().answers.contains_key("well"));
}

#[test]
fn all_the_changes_go_in_or_none_do() {
    let town = Town::with(PLAN);
    let why = town.refused(&[
        version("0.4.13"),
        remove("bucket"),
        add_after("well", "- Look: `go 1\n  Wait:"),
        add_to("Well", "- Look [id: look]"),
    ]);
    let lines: Vec<_> = why.lines().filter(|line| line.starts_with("- Change")).collect();
    assert_eq!(lines.len(), 4, "{why}");
    assert_eq!(lines[0], "- Change 2: The plan has no step that goes by \"bucket\".");
    assert!(
        lines[1].starts_with("- Change 3, line 1: A backtick") && lines[2].starts_with("- Change 3, line 2: "),
        "{why}"
    );
    assert!(lines[3].contains("no section called \"Well\". It has \"Build\", \"The well\", \"Questions\"."), "{why}");
    let ids = "- Build: [id: build]\n- The well: [id: well] [id: the cat sits there]\n- Questions: [id: dark]";
    assert!(why.ends_with(ids), "{why}");
    assert!(town.refused(&[]).contains("no changes"));
}

#[test]
fn what_cant_be_changed_is_said() {
    let town = Town::with(PLAN);
    for (change, words) in [
        (replace("well", "- Draw water [id: bucket]"), "goes by \"well\""),
        (replace("well", "Draw water"), "line 1: There are no steps"),
        (replace("well", "- Draw water\n- Drink it"), "line 2: This isn't part of the step"),
        (replace("well", "- Draw water\n\n## Next"), "line 3: "),
        (replace("", "- Draw water"), "Say which step in `id`"),
        (replace("well", ""), "Write the whole step"),
        (replace("well", "```\ngo 1\n```"), "Start the step with"),
        (add_after("well", "- Drink"), "`[id: …]` of its own"),
        (add_after("well", "- Drink [id: Dark]"), "already has a step that goes by \"Dark\""),
        (add_after("", "- Drink [id: drink]"), "Say where it goes"),
        (version("the next one"), "new version"),
        // These only show in the whole plan.
        (replace("well", "- Draw water [note: missing]"), "line 1: There's no note called \"missing\""),
        (replace("dark", "- The cat sits there [id: dark]\n  See: x"), ""),
    ] {
        if words.is_empty() {
            town.change(&[change]).unwrap();
        } else {
            let why = town.refused(&[change]);
            assert!(why.contains(words), "{words}\n\n{why}");
        }
    }
    let all = ["build", "well", "the cat sits there", "dark"].map(remove);
    assert!(town.refused(&all).contains("no steps left"));
}

#[test]
fn a_section_goes_with_its_last_step_unless_another_comes() {
    let town = Town::with(PLAN);
    // Moved, which it can be with its answer.
    town.answer("dark");
    town.change(&[remove("dark"), add_after("build", "- Is it dark? [id: dark]"), remove("build")]).unwrap();
    assert!(town.text().contains("\n## Build\n- Is it dark? [id: dark]\n\n## The well\n"), "{}", town.text());
    assert!(!town.text().contains("Questions") && town.plan().answers.contains_key("dark"));
    town.change(&[remove("dark"), add_to("build", "- Pull [id: pull]")]).unwrap();
    assert!(town.text().contains("\n## Build\n- Pull [id: pull]\n\n## The well\n"), "{}", town.text());
    town.change(&[remove("pull"), remove("well")]).unwrap();
    assert_eq!(
        town.text(),
        "# Rain\nBranch: feature/rain\nVersion: 0.4.12\n\n## The well\nIt's behind the bakery.\n\n- The cat sits there\n\n"
    );
}

#[test]
fn a_step_for_several_notes_is_one_to_change() {
    let town = Town::with("# Rain\nBranch: rain\n- Look");
    let note = || town.store.create("Town", &Note::default(), Local::now()).unwrap().id;
    let (one, other) = (note(), note());
    let keys = town.change(&[add_after("look", &format!("- Walk [note: {one}] [id: walk]"))]).unwrap();
    assert_eq!(keys, [["walk"]]);
    town.answer("walk");
    let keys = town.change(&[replace("walk", &format!("- Walk [note: {one}, {other}]"))]).unwrap();
    assert_eq!(keys, [[format!("walk [{one}]"), format!("walk [{other}]")]]);
    assert_eq!(town.plan().answers.keys().collect::<Vec<_>>(), [&format!("walk [{one}]")]);
    assert_eq!(ids(&town.plan().plan), "- Steps: [id: look] [id: walk]");
    // Dogear deletes a note some time after it's fixed, and the step can still be changed.
    fs::remove_dir_all(town.store.folder("Town", &other).unwrap()).unwrap();
    town.change(&[replace("walk", &format!("- Run [note: {one}, {other}]"))]).unwrap();
    town.change(&[remove("walk"), add_to("steps", "- Up [id: up]")]).unwrap();
    assert!(town.text().ends_with("- Look\n- Up [id: up]\n"));
}

#[test]
fn a_plan_written_in_another_way_can_be_changed_too() {
    let town = Town::with(
        "1. Build\r\n\r\n* Close it. Then tell me it's done.\r\n\r\nPeople\r\n\r\n* Talk to the baker\r\n\r\nQuestions\r\n\r\n\
         1. Too dark?\r\n2. Too loud?\r\n",
    );
    town.change(&[
        version("0.5"),
        replace("too dark?", "- Is it too dark?"),
        add_after("too loud?", "- Too wet? [id: wet]"),
    ])
    .unwrap();
    town.change(&[remove("talk to the baker"), replace("close it.", "- Close it, please")]).unwrap();
    assert_eq!(
        town.text(),
        "Version: 0.5\r\n1. Build\r\n\r\n- Close it, please [id: close it.]\r\n\r\nQuestions\r\n\r\n\
         1. Is it too dark? [id: too dark?]\r\n2. Too loud?\r\n2. Too wet? [id: wet]\r\n"
    );
    let names: Vec<_> = town.plan().plan.sections.into_iter().map(|section| section.name).collect();
    assert_eq!(names, ["Build", "Questions"]);
    // Without the step between them, "1. Too dark?" would be the heading of the ones after it.
    let town = Town::with("## Look\n1. Too dark?\n2. Too loud?\n   See: x\n\nPeople\n\n* Talk to the baker\n");
    assert!(town.refused(&[remove("too loud?")]).contains("Send all of it with `send_plan`"));
}

#[test]
fn mistakes_that_were_there_stop_nothing() {
    let town = Town::with("# Rain\nBranch: rain\n\n## Nothing\n\n## Look\n- Stop:\n- Look: `go 1\n- Up\n");
    town.change(&[add_after("up", "- Down [id: down]")]).unwrap();
    assert!(town.text().contains("## Nothing") && town.text().ends_with("- Up\n- Down [id: down]\n"));
    assert!(town.refused(&[replace("down", "- Down: `go 2")]).contains("- Change 1, line 1: "));
    let why = town.refused(&[add_after("up", "- Lower [id: up]")]);
    assert!(why.contains("already has a step that goes by \"up\""), "{why}");
}

#[test]
fn a_change_cant_bring_a_place_that_you_would_have_to_read() {
    let town = Town::with(PLAN);
    // The plan has one from before, and that one doesn't stop another change.
    town.change(&[replace("the cat sits there", "- A cat")]).unwrap();
    let old = replace("well", "- Draw water\n  Do: Walk there: `go well`");
    let why = town.refused(std::slice::from_ref(&old));
    assert!(why.contains("- Change 1, line 2: ") && why.contains("`There: go well`"), "{why}");
    // A server from before took it.
    town.store.change_plan("Town", &town.plan().name, &[old], false).unwrap();
    assert!(town.text().contains("  Do: Walk there: `go well`"));
}
