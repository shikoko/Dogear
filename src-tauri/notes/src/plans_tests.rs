use super::*;
use crate::note::Note;
use chrono::TimeZone;
use std::time::Duration;

const PLAN: &str =
    "# Rain\nBranch: feature/rain\nVersion: 0.4.12\n## Build\n- Pull\n- Build\n## Look\n- The bench: `go 1 2`\n";

fn store() -> (tempfile::TempDir, Store) {
    let folder = tempfile::tempdir().unwrap();
    let store = Store::new(folder.path().to_path_buf());
    (folder, store)
}

/// As an agent does it. `ago` is in minutes.
fn write_plan(store: &Store, project: &str, name: &str, text: &str, ago: u64) {
    let folder = store.plans_folder(project);
    fs::create_dir_all(&folder).unwrap();
    let file = folder.join(format!("{name}.md"));
    fs::write(&file, text).unwrap();
    age(&file, ago);
}

fn age(file: &Path, minutes: u64) {
    let at = SystemTime::now() - Duration::from_secs(minutes * 60);
    fs::File::options().write(true).open(file).unwrap().set_modified(at).unwrap();
}

fn now() -> DateTime<Local> {
    Local.with_ymd_and_hms(2026, 12, 24, 18, 42, 10).unwrap()
}

/// A note that Claude says is fixed.
fn to_check(store: &Store, project: &str) -> String {
    let note = Note { text: "The bench".into(), ..Note::default() };
    let id = store.create(project, &note, now()).unwrap().id;
    store.change(project, &id, |note| (note.status, note.fix) = (Status::Check, "Moved it".into())).unwrap();
    id
}

#[test]
fn answers_are_kept_and_lead_to_the_next_step() {
    let (_folder, store) = store();
    write_plan(&store, "Town", "rain", PLAN, 0);
    assert_eq!(store.plan("Town", "rain").unwrap().on, "pull");
    store.answer_step("Town", "rain", "pull", Some((Verdict::Done, "")), true).unwrap();
    assert_eq!(store.plan("Town", "rain").unwrap().on, "build");
    store.go_to_step("Town", "rain", "the bench").unwrap();
    // The one that was left out is next, and then there's none.
    store.answer_step("Town", "rain", "the bench", Some((Verdict::Wrong, " It's in the wall ")), true).unwrap();
    let plan = store.plan("Town", "rain").unwrap();
    assert_eq!((plan.on.as_str(), plan.answers["the bench"].text.as_str()), ("build", "It's in the wall"));
    assert_eq!(plan.answers["the bench"].version, "0.4.12");
    store.answer_step("Town", "rain", "build", Some((Verdict::Done, "")), true).unwrap();
    assert_eq!(store.plan("Town", "rain").unwrap().on, "");
    store.answer_step("Town", "rain", "build", None, false).unwrap();
    let plan = store.plan("Town", "rain").unwrap();
    assert!(plan.on == "build" && !plan.answers.contains_key("build"));
    assert_eq!(plan.place("the bench"), "Step 3 of 3");
}

#[test]
fn a_plan_thats_written_again_keeps_its_ticks() {
    let (_folder, store) = store();
    write_plan(&store, "Town", "rain", PLAN, 0);
    store.answer_step("Town", "rain", "pull", Some((Verdict::Done, "")), true).unwrap();
    write_plan(&store, "Town", "rain", &PLAN.replace("- Build", "- Build it twice\n- Build"), 0);
    let plan = store.plan("Town", "rain").unwrap();
    assert!(plan.answers.contains_key("pull"));
    assert_eq!((plan.plan.steps().count(), plan.on.as_str()), (4, "build"));
}

#[test]
fn a_step_about_a_note_answers_the_note() {
    let (_folder, store) = store();
    let id = to_check(&store, "Town");
    write_plan(&store, "Town", "rain", &format!("- The bench is gone [note: {id}]\n- Look"), 0);
    let status = || store.list().remove(0).note.status;
    let answer = |answer| store.answer_step("Town", "rain", "the bench is gone", answer, false).unwrap();
    answer(Some((Verdict::Done, "")));
    assert_eq!(status(), Status::Fixed);
    answer(Some((Verdict::Wrong, "Now it's in the wall")));
    let note = store.list().remove(0).note;
    assert_eq!((note.status, note.still_wrong.len()), (Status::Claude, 1));
    answer(Some((Verdict::Wrong, "It's still in the wall")));
    let note = store.list().remove(0).note;
    assert_eq!((note.still_wrong.len(), note.still_wrong[0].text.as_str()), (1, "It's still in the wall"));
    answer(None);
    assert_eq!(status(), Status::Check);
    assert!(store.plan("Town", "rain").unwrap().answers.is_empty());
    // Answered in Check this instead.
    store.close("Town", &id).unwrap();
    assert_eq!(store.plan("Town", "rain").unwrap().answers["the bench is gone"].verdict, Verdict::Done);
}

#[test]
fn a_note_that_isnt_waiting_for_an_answer_is_left_alone() {
    let (_folder, store) = store();
    let id = store.create("Town", &Note { text: "The bench".into(), ..Note::default() }, now()).unwrap().id;
    write_plan(&store, "Town", "rain", &format!("- The bench [note: {id}]\n- Gone [note: missing]"), 0);
    for key in ["the bench", "gone"] {
        store.answer_step("Town", "rain", key, Some((Verdict::Done, "")), true).unwrap();
    }
    assert_eq!(store.list().remove(0).note.status, Status::New);
    assert_eq!(store.plan("Town", "rain").unwrap().answers.len(), 2);
}

#[test]
fn copied_results_take_their_notes_along() {
    let (_folder, store) = store();
    let id = store.create("Town", &Note { text: "Too dark".into(), ..Note::default() }, now()).unwrap().id;
    write_plan(&store, "Town", "rain", PLAN, 0);
    store.answer_step("Town", "rain", "pull", Some((Verdict::Wrong, "Too dark")), true).unwrap();
    store.told_results("Town", "rain", &[id]).unwrap();
    assert_eq!(store.list().remove(0).note.status, Status::Claude);
    assert!(store.plan("Town", "rain").unwrap().answers["pull"].told);
    store.answer_step("Town", "rain", "pull", Some((Verdict::Done, "")), true).unwrap();
    assert!(!store.plan("Town", "rain").unwrap().answers["pull"].told);
}

#[test]
fn a_pasted_plan_is_kept_as_it_was() {
    let (_folder, store) = store();
    let made = store.add_plan("Lantern: Town", PLAN, now()).unwrap();
    assert_eq!((made.project.as_str(), made.name.as_str()), ("Lantern Town", "feature-rain"));
    assert_eq!(fs::read_to_string(&made.file).unwrap(), PLAN);
    assert!(store.add_plan("Town", "Hello there", now()).unwrap_err().to_string().contains("no steps"));
    assert_eq!(store.plans().len(), 1);
}

#[test]
fn a_plan_for_the_same_work_takes_the_others_place() {
    let (_folder, store) = store();
    // As an agent named it before there was a rule for that.
    write_plan(&store, "Town", "rainy-evenings", PLAN, 5);
    store.answer_step("Town", "rainy-evenings", "pull", Some((Verdict::Done, "")), true).unwrap();
    let made = store.add_plan("Town", &format!("{PLAN}- The lamp"), now()).unwrap();
    assert_eq!((made.name.as_str(), made.plan.steps().count()), ("rainy-evenings", 4));
    assert!(made.answers.contains_key("pull"));
    // Another branch is other work, and so is something new on a branch whose plan is finished.
    assert_eq!(store.add_plan("Town", "Branch: fix/a\n- Look", now()).unwrap().name, "fix-a");
    store.answer_step("Town", "fix-a", "look", Some((Verdict::Done, "")), true).unwrap();
    store.told_results("Town", "fix-a", &[]).unwrap();
    assert_eq!(store.add_plan("Town", "Branch: fix/a\n- Look", now()).unwrap().name, "fix-a");
    let other = store.add_plan("Town", "# Snow\nBranch: fix/a\n- Listen", now()).unwrap();
    assert_eq!(other.name, "2026-12-24 184210 Snow");
    assert_eq!(store.plans().len(), 3);
}

#[test]
fn a_step_can_be_opened_again_and_keeps_what_you_said() {
    let (_folder, store) = store();
    let answer = |answer| store.answer_step("Town", "rain", "pull", answer, true).unwrap();
    write_plan(&store, "Town", "rain", PLAN, 5);
    answer(Some((Verdict::Wrong, "It stops")));
    store.told_results("Town", "rain", &[]).unwrap();
    let file = store.plans_folder("Town").join("rain.md");
    let again = |why: &str| {
        fs::write(&file, PLAN.replace("- Pull", &format!("- Pull [again: {why}]"))).unwrap();
        age(&store.plans_folder("Town").join("rain.json"), 1);
        store.plan("Town", "rain").unwrap()
    };
    let plan = again("a new build");
    assert!(!plan.answers.contains_key("pull") && plan.is_live());
    assert_eq!((plan.before["pull"].text.as_str(), plan.on.as_str()), ("It stops", "pull"));
    answer(Some((Verdict::Done, "")));
    let plan = store.plan("Town", "rain").unwrap();
    assert!(plan.before.is_empty() && plan.on == "build");
    assert_eq!((plan.answers["pull"].verdict, plan.answers["pull"].before.len()), (Verdict::Done, 1));
    // The same words don't open it a second time, and new ones do.
    assert!(again("a new build").before.is_empty());
    assert_eq!(again("the build after that").before["pull"].before[0].text, "It stops");
    answer(Some((Verdict::Wrong, "Again")));
    assert_eq!(store.plan("Town", "rain").unwrap().answers["pull"].before.len(), 2);
    answer(None);
    let plan = store.plan("Town", "rain").unwrap();
    assert_eq!((plan.before["pull"].verdict, plan.before["pull"].before.len()), (Verdict::Done, 1));
}

#[test]
fn a_step_you_said_was_wrong_opens_again_when_its_note_is_fixed() {
    let (_folder, store) = store();
    write_plan(&store, "Town", "rain", PLAN, 0);
    let say = |text: &str| {
        let note = Note { text: text.into(), ..Note::default() };
        store.wrong_at("Town", "rain", "pull", &note, now()).unwrap()
    };
    let Wrong::New(made) = say("It stops") else { panic!("there was no note to send back") };
    let plan = || store.plan("Town", "rain").unwrap();
    assert_eq!(
        (plan().answers["pull"].verdict, plan().answers["pull"].note.as_str()),
        (Verdict::Wrong, made.id.as_str())
    );
    store.told_results("Town", "rain", std::slice::from_ref(&made.id)).unwrap();
    assert!(plan().answers["pull"].told);

    let fixed = |fix: &str| {
        store.change("Town", &made.id, |note| (note.status, note.fix) = (Status::Check, fix.into())).unwrap();
    };
    fixed("Pulled harder");
    assert_eq!(
        (plan().before["pull"].text.as_str(), plan().plan.steps().next().unwrap().note.as_str()),
        ("It stops", made.id.as_str())
    );
    assert!(matches!(say("Still stops"), Wrong::SentBack(id) if id == made.id));
    assert_eq!((plan().answers["pull"].text.as_str(), plan().answers["pull"].before.len()), ("Still stops", 1));
    fixed("Pushed");
    store.answer_step("Town", "rain", "pull", Some((Verdict::Done, "")), true).unwrap();
    assert_eq!(store.list().remove(0).note.status, Status::Fixed);
    assert_eq!((store.list().len(), plan().answers["pull"].before.len()), (1, 2));
}

#[test]
fn what_cant_be_read_says_why_and_is_never_written_over() {
    let (_folder, store) = store();
    write_plan(&store, "Town", "empty", "Hello", 0);
    assert!(store.plan("Town", "empty").unwrap().unreadable.contains("no steps"));
    fs::write(store.plans_folder("Town").join("empty.md"), [0xff, 0xfe, 0x41]).unwrap();
    assert!(store.plan("Town", "empty").unwrap().unreadable.contains("couldn't be read"));

    write_plan(&store, "Town", "rain", PLAN, 0);
    let answers = store.plans_folder("Town").join("rain.json");
    fs::write(&answers, "{ broken").unwrap();
    assert!(store.answer_step("Town", "rain", "pull", Some((Verdict::Done, "")), true).is_err());
    assert_eq!(fs::read_to_string(&answers).unwrap(), "{ broken");
}

#[test]
fn only_plans_can_be_reached() {
    let (_folder, store) = store();
    write_plan(&store, "Town", "rain", PLAN, 0);
    store.plan_guide("Town").unwrap();
    for (project, name) in [("..", "rain"), ("Town", "../plans/rain"), ("Town", GUIDE), ("Town", "missing"), ("", "")] {
        assert!(store.plan(project, name).is_err(), "{project} / {name}");
    }
    assert_eq!(store.plans().len(), 1, "how to write one isn't a plan");
}

#[test]
fn a_note_says_how_to_write_a_plan() {
    let (_folder, store) = store();
    let made = store.create("Town", &Note::default(), now()).unwrap();
    let page = fs::read_to_string(made.folder.join("note.md")).unwrap();
    assert!(page.contains("../plans/how-to-write-one.md"));
    assert!(made.folder.join("../plans/how-to-write-one.md").is_file());
}

#[test]
fn the_plan_in_the_guide_reads_as_the_guide_says() {
    // Built on Windows, the guide's own lines end in \r\n.
    let guide = GUIDE_WORDS.replace("\r\n", "\n");
    let example = guide.split("```markdown\n").nth(1).unwrap().split("```").next().unwrap();
    let plan = plan::read(example);
    assert_eq!(plan::read(&example.replace('\n', "\r\n")), plan);
    assert_eq!((plan.title.as_str(), plan.branch.as_str()), ("Rainy evenings", "feature/rainy-evenings"));
    let steps: Vec<_> = plan.steps().collect();
    let kinds = |kind| steps.iter().filter(|step| step.kind == kind).count();
    assert_eq!((steps.len(), kinds(plan::Kind::Stop), kinds(plan::Kind::Ask)), (12, 2, 1));
    let commands: Vec<_> = steps[8].parts.iter().map(|part| part.commands.join(" ")).collect();
    assert_eq!(commands, ["", "go well", "moon full", "", ""]);
    let only: Vec<_> = steps.iter().filter_map(|step| step.only.as_ref()).map(|it| (&it.step[..], it.yes)).collect();
    assert_eq!(only, [("build", true), ("build", false), ("build", false)]);
    assert!(steps[5].parts[0].is_new && steps[5].parts[0].commands == ["feature/new-houses"]);
    assert!(crate::plan_check::mistakes(example).is_empty() && crate::plan_there::elsewhere(example).is_empty());
    assert_eq!(steps[9].note, "2026-12-24 184210 the-bench-is-blocking-the-door");
    assert_eq!(steps[10].commands, ["weather rain", "weather clear"]);
    // The keys in its other example.
    for key in [&steps[4].key, &steps[10].key, &steps[11].key] {
        assert!(guide.contains(&format!("\"{key}\"")), "{key}");
    }
}

#[test]
fn a_changed_plan_or_answer_is_noticed() {
    let (_folder, store) = store();
    write_plan(&store, "Town", "rain", PLAN, 5);
    let written = store.stamp();
    assert_eq!(written, store.stamp());
    store.go_to_step("Town", "rain", "build").unwrap();
    let answered = store.stamp();
    assert_ne!(written, answered);
    write_plan(&store, "Town", "rain", PLAN, 3);
    assert_ne!(answered, store.stamp());
}

#[test]
fn a_plan_has_begun_once_you_go_to_a_step_for_each_version() {
    let (_folder, store) = store();
    let begun = || store.plan("Town", "rain").map(|plan| (plan.begun, plan.on)).unwrap();
    write_plan(&store, "Town", "rain", PLAN, 5);
    assert_eq!(begun(), (false, "pull".into()));
    // Opening it is only looking.
    store.go_to_step("Town", "rain", "").unwrap();
    assert_eq!(begun(), (false, "pull".into()));
    store.go_to_step("Town", "rain", "pull").unwrap();
    assert_eq!(begun(), (true, "pull".into()));
    write_plan(&store, "Town", "rain", &PLAN.replace("0.4.12", "0.4.13"), 0);
    assert!(!begun().0);
    store.answer_step("Town", "rain", "pull", Some((Verdict::Done, "")), true).unwrap();
    assert_eq!(begun(), (true, "build".into()));
}

#[test]
fn a_plan_with_answers_from_an_older_dogear_has_begun() {
    let (_folder, store) = store();
    write_plan(&store, "Town", "rain", PLAN, 0);
    let kept = store.plans_folder("Town").join("rain.json");
    fs::write(&kept, r#"{ "on": "", "steps": {} }"#).unwrap();
    assert!(!store.plan("Town", "rain").unwrap().begun);
    fs::write(&kept, r#"{ "on": "", "steps": { "pull": { "verdict": "done" } } }"#).unwrap();
    assert!(store.plan("Town", "rain").unwrap().begun);
}
