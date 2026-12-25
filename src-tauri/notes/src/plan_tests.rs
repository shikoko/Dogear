use super::*;
use crate::plan_step::{commands_in, linked};

/// Each section as "name: step | step", with S for a stop and Q for a question.
fn outline(plan: &Plan) -> Vec<String> {
    let mark = |step: &Step| match step.kind {
        Kind::Step => step.text.clone(),
        Kind::Stop => format!("S {}", step.text),
        Kind::Ask => format!("Q {}", step.text),
    };
    let steps = |section: &Section| section.steps.iter().map(mark).collect::<Vec<_>>().join(" | ");
    plan.sections.iter().map(|section| format!("{}: {}", section.name, steps(section))).collect()
}

fn commands(plan: &Plan) -> Vec<Vec<String>> {
    plan.steps().map(|step| step.commands.clone()).collect()
}

#[test]
fn a_plan_written_for_dogear() {
    let plan = read(
        "# Rainy evenings\n\nBranch: `feature/rain`\nVersion: 0.4.12\n\n## Build\n\n- Pull and build: `make game`\n\
         - [ ] Start the game\n- **Stop:** Tell me, so I can read the report\n\n## Your notes\n\n\
         - The bench is out of the doorway: `go 120 40` [note: 2026-12-24 184210 the-bench]\n\n\
         ## Questions\n\n1. Is the rain too heavy?\n2. Should lanterns go out?\n",
    );
    assert_eq!((plan.title.as_str(), plan.branch.as_str()), ("Rainy evenings", "feature/rain"));
    assert_eq!(plan.version, "0.4.12");
    assert_eq!(
        outline(&plan),
        [
            "Build: Pull and build | Start the game | S Tell me, so I can read the report",
            "Your notes: The bench is out of the doorway",
            "Questions: Q Is the rain too heavy? | Q Should lanterns go out?",
        ]
    );
    assert_eq!(commands(&plan)[..4], [vec!["make game".to_string()], vec![], vec![], vec![]]);
    let bench = plan.steps().nth(3).unwrap();
    assert_eq!(
        (bench.note.as_str(), &bench.parts[0].commands[..]),
        ("2026-12-24 184210 the-bench", &["go 120 40".into()][..])
    );
}

#[test]
fn a_plan_pasted_from_a_conversation() {
    let plan = read(
        "1. Build\n\n* Close the editor and build. If it fails, stop and send me the error.\n\n2. Try it on a copy\n\n\
         * Look only at the rain. Then tell me it’s done, so I can read its report before you go on.\n\
         * When I say it's fine, choose Use it.\n\nThis takes a minute.\n\n3. The walk\nStart (full screen)\n\n\
         * The lamps come on one by one.\n\nPeople\n\n* `talk baker` and `talk smith`: they mention the rain.\n\
         * `wish bread`, talk, say yes, `give coin`.\n* Bump into someone.\n\n\
         What I'd like to hear from you\n\n1. Is it too dark?\n2. Is 4.5 m far enough?\n\nSend anything odd as before.",
    );
    assert_eq!(
        outline(&plan),
        [
            "Build: Close the editor and build. If it fails, stop and send me the error.",
            "Try it on a copy: Look only at the rain. | S Then tell me it’s done, so I can read its report before you \
             go on. | When I say it's fine, choose Use it.",
            "Start (full screen): The lamps come on one by one.",
            "People: They mention the rain. | `wish bread`, talk, say yes, `give coin`. | Bump into someone.",
            "What I'd like to hear from you: Q Is it too dark? | Q Is 4.5 m far enough?",
        ]
    );
    assert_eq!(plan.sections[1].about, "This takes a minute.");
    assert_eq!(plan.sections[4].about, "Send anything odd as before.");
    assert_eq!(commands(&plan)[5..7], [["talk baker", "talk smith"], ["wish bread", "give coin"]]);
}

#[test]
fn long_steps_and_blocks_of_code_stay_together() {
    let plan = read("- Walk to the well\n  and look down.\n\n  It's deep.\n- Run this:\n\n```\none\ntwo\n```\n");
    assert_eq!(outline(&plan), [": Walk to the well and look down. It's deep. | Run this:"]);
    assert_eq!(commands(&plan)[1], ["one\ntwo"]);
}

#[test]
fn commands_are_only_taken_out_where_the_sentence_still_makes_sense() {
    let step = |text: &str| {
        let (words, commands) = commands_in(text);
        (words, commands.len())
    };
    assert_eq!(step("The \"=\": `go 1 2`"), ("The \"=\"".into(), 1));
    assert_eq!(step("The menu opens. `menu`, `back`"), ("The menu opens.".into(), 2));
    assert_eq!(step("Commit it as `rain/4`."), ("Commit it as `rain/4`.".into(), 1));
    assert_eq!(step("`busy`: arms at their jobs"), ("Arms at their jobs".into(), 1));
    assert_eq!(step("`only this`"), (String::new(), 1));
    assert_eq!(step("An odd ` one"), ("An odd ` one".into(), 0));
}

#[test]
fn a_note_can_be_given_by_its_path() {
    let (words, note) = linked("The bench (note: `C:\\Dogear\\Town\\2026 the-bench\\note.md`) is gone");
    assert_eq!((words.as_str(), note), ("The bench is gone", vec!["2026 the-bench".to_string()]));
}

#[test]
fn a_step_to_test_again_is_still_the_same_step() {
    let plan = read(
        "- The lamps come on: `weather rain` [again: they're brighter now]\n- The bench [note: 1 a] [again: moved]",
    );
    let steps: Vec<_> = plan.steps().collect();
    assert_eq!((steps[0].key.as_str(), steps[0].again.as_str()), ("the lamps come on", "they're brighter now"));
    assert_eq!(steps[0].commands, ["weather rain"]);
    assert_eq!((steps[1].key.as_str(), steps[1].note.as_str(), steps[1].again.as_str()), ("the bench", "1 a", "moved"));
}

#[test]
fn a_step_keeps_its_key_when_the_plan_grows() {
    let keys = |text: &str| read(text).steps().map(|step| step.key.clone()).collect::<Vec<_>>();
    let before = keys("## A\n- Pull\n- Look\n## B\n- Look");
    assert_eq!(before, ["pull", "look", "look (2)"]);
    assert_eq!(keys("## New\n- First\n## A\n-  pull\n- Look\n- Look")[1..], before);
}

#[test]
fn nothing_to_test_is_no_plan() {
    assert_eq!(read("").steps().count(), 0);
    assert_eq!(read("Hello.\n\nHow are you?").steps().count(), 0);
    assert_eq!(read("# \n## \n- \n``` ").steps().count(), 0);
}

#[test]
fn links_and_bold_are_only_their_words() {
    assert_eq!(plain("**Open** [the page](https://a.b/c) and `a**b`"), "Open the page and `a**b`");
    assert_eq!(plain("An [odd](one"), "An [odd](one");
}

#[test]
fn sentences_under_the_title_are_about_the_plan() {
    let plan =
        read("# Rain\nBranch: rain\nVersion: 1.2\n\nIt can rain now.\nLook at the lamps first.\n\n## Build\n- Pull");
    let sections: Vec<_> =
        plan.sections.iter().map(|it| (it.name.as_str(), it.about.as_str(), it.steps.len())).collect();
    assert_eq!(sections, [("", "It can rain now.\nLook at the lamps first.", 0), ("Build", "", 1)]);
}
