//! The server as an agent uses it: messages in, messages out.

use std::fs;

use chrono::{Local, TimeDelta};
use serde_json::{Value, json};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};

use super::*;
use crate::note::Note;
use crate::plan_answers::Verdict;
use crate::settings::Settings;

struct Agent {
    folder: tempfile::TempDir,
    store: Store,
    made: i64,
}

impl Agent {
    fn new() -> Self {
        let folder = tempfile::tempdir().unwrap();
        let store = Store::new(folder.path().to_path_buf());
        Self { folder, store, made: 0 }
    }

    /// Each one is a minute newer than the one before.
    fn note(&mut self, project: &str, text: &str, clip_seconds: f64) -> String {
        self.made += 1;
        let at = Local::now() + TimeDelta::minutes(self.made);
        let note = Note { text: text.into(), clip_seconds, ..Note::default() };
        format!("{project}/{}", self.store.create(project, &note, at).unwrap().id)
    }

    /// Sends messages to a server on the same folder, and gives its answers.
    fn say(&self, messages: &[Value]) -> Vec<Value> {
        let server = Server::new(Store::new(self.folder.path().to_path_buf()));
        tokio::runtime::Runtime::new().unwrap().block_on(async {
            let (mine, its) = tokio::io::duplex(1 << 20);
            let running = tokio::spawn(async move {
                if let Ok(running) = server.serve(tokio::io::split(its)).await {
                    let _ = running.waiting().await;
                }
            });
            let (read, mut write) = tokio::io::split(mine);
            let mut lines = BufReader::new(read).lines();
            let mut answers = Vec::new();
            for message in messages {
                write.write_all(format!("{message}\n").as_bytes()).await.unwrap();
                if message.get("id").is_some() {
                    answers.push(serde_json::from_str(&lines.next_line().await.unwrap().unwrap()).unwrap());
                }
            }
            drop((write, lines));
            let _ = running.await;
            answers
        })
    }

    fn ready(&self, notes: &[Value], branch: &str) -> (bool, String) {
        self.call("ready_to_check", json!({ "notes": notes, "branch": branch }))
    }

    /// Starts as Claude Code did before July 2026, and calls one tool.
    fn call(&self, tool: &str, with: Value) -> (bool, String) {
        let answer = self.say(&[
            json!({ "jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {
                "protocolVersion": "2025-11-25", "capabilities": {},
                "clientInfo": { "name": "claude-code", "version": "2" } } }),
            json!({ "jsonrpc": "2.0", "method": "notifications/initialized" }),
            json!({ "jsonrpc": "2.0", "id": 2, "method": "tools/call", "params": { "name": tool, "arguments": with } }),
        ]);
        let result = &answer[1]["result"];
        let text = result["content"][0]["text"].as_str().unwrap_or_default().to_string();
        (result["isError"] != json!(true) && !result.is_null(), text)
    }
}

#[test]
fn an_agent_of_either_kind_is_told_what_dogear_is() {
    let agent = Agent::new();
    let new = json!({ "_meta": {
        "io.modelcontextprotocol/protocolVersion": "2026-07-28",
        "io.modelcontextprotocol/clientCapabilities": {},
        "io.modelcontextprotocol/clientInfo": { "name": "claude-code", "version": "2" } } });
    let answers = agent.say(&[
        json!({ "jsonrpc": "2.0", "id": 1, "method": "server/discover", "params": new }),
        json!({ "jsonrpc": "2.0", "id": 2, "method": "tools/list", "params": new }),
    ]);
    assert!(answers[0]["result"]["instructions"].as_str().unwrap().starts_with("Dogear keeps"), "{}", answers[0]);
    let tools = answers[1]["result"]["tools"].as_array().unwrap();
    let names: Vec<_> = tools.iter().map(|tool| tool["name"].as_str().unwrap()).collect();
    // Not every AI's program looks up what a tool takes somewhere else in its own description.
    assert!(!answers[1].to_string().contains("$ref"), "{}", answers[1]);
    assert_eq!(
        names,
        ["label_notes", "list_notes", "read_note", "read_results", "ready_to_check", "see_pictures", "send_plan"]
    );
    // Claude Code cuts what a tool says about itself at this length, too.
    let longest = tools.iter().filter_map(|tool| tool["description"].as_str()).map(str::len).max().unwrap();
    assert!(longest < 2048, "{longest}");
    // The example it gives is right, but for the note that isn't there.
    let words = tools.iter().find(|tool| tool["name"] == "send_plan").unwrap()["description"].as_str().unwrap();
    let example = words.split("```").nth(1).unwrap().strip_prefix("markdown\n").unwrap();
    let mistakes = agent.store.check_plan("Lantern Town", example);
    assert!(mistakes.len() == 1 && mistakes[0].words.starts_with("There's no note"), "{mistakes:?}");
    assert!(tools.iter().all(|tool| tool["description"].as_str().is_some_and(|words| words.contains("Dogear"))));
    let old = agent.call("list_notes", json!({}));
    assert_eq!(old, (true, "There are no notes to do.".into()));
}

#[test]
fn what_claude_is_told_fits() {
    assert!(INSTRUCTIONS.len() < 2048, "{}", INSTRUCTIONS.len());
}

#[test]
fn from_a_new_note_to_one_thats_ready_to_check() {
    let mut agent = Agent::new();
    let name = agent.note("Lantern Town", "The bench is blocking the door", 0.0);
    agent.note("Paintbox", "The list jumps", 0.0);
    let (_, all) = agent.call("list_notes", json!({}));
    assert!(
        all.starts_with("2 notes") && all.contains(&format!("`{name}`: new, no labels yet\n  > The bench")),
        "{all}"
    );
    let (_, one) = agent.call("list_notes", json!({ "project": "lantern town" }));
    assert!(one.starts_with("1 note.") && !one.contains("Paintbox"), "{one}");
    assert!(agent.call("list_notes", json!({ "project": "Nowhere" })).1.contains("Lantern Town, Paintbox"));

    let (_, read) = agent.call("read_note", json!({ "note": name }));
    assert!(read.contains("> The bench is blocking the door") && read.contains("`ready_to_check`"), "{read}");
    assert!(!read.contains("set `status`"), "{read}");
    assert!(agent.call("list_notes", json!({})).1.contains(&format!("`{name}`: with you")));

    let (worked, why) = agent.ready(&[json!({ "note": name, "fix": "Moved the bench." })], "");
    assert!(!worked && why.contains("`after_picture`"), "{why}");
    let picture = agent.folder.path().join("shot.png");
    fs::write(&picture, b"\x89PNG\r\n\x1a\n...").unwrap();
    let fixed = json!({ "note": name, "fix": "Moved the bench.", "after_picture": picture });
    let (worked, said) = agent.ready(&[fixed], "");
    assert!(worked, "{said}");
    let note = agent.store.list().into_iter().find(|listed| listed.project == "Lantern Town").unwrap().note;
    assert_eq!((note.status, note.fix_picture.as_str()), (Status::Check, "fix.png"));
    assert!(agent.call("list_notes", json!({})).1.contains("1 waiting for the person to check"));

    let id = name.split_once('/').unwrap().1;
    agent.store.send_back("Lantern Town", id, "Now it's in the wall").unwrap();
    let (_, back) = agent.call("list_notes", json!({}));
    assert!(back.contains("came back") && back.contains("Still wrong: > Now it's in the wall"), "{back}");
}

#[test]
fn a_change_has_to_be_read_before_the_note_is_answered() {
    let mut agent = Agent::new();
    let name = agent.note("Lantern Town", "The bench blocks the door", 0.0);
    let id = name.split_once('/').unwrap().1;
    agent.call("read_note", json!({ "note": name }));
    agent.store.add("Lantern Town", id, "Only after loading a save", Local::now()).unwrap();

    let (_, listed) = agent.call("list_notes", json!({}));
    assert!(listed.contains("changed since you read it") && listed.contains("Added later: > Only after"), "{listed}");
    let fixed = json!({ "note": name, "fix": "Moved the bench.", "why_no_after": "It's night." });
    let (worked, why) = agent.ready(std::slice::from_ref(&fixed), "");
    assert!(!worked && why.contains("Call `read_note` again"), "{why}");
    assert_eq!(agent.store.one("Lantern Town", id).unwrap().note.status, Status::Claude);

    assert!(agent.call("read_note", json!({ "note": name })).1.contains("> Only after loading a save"));
    assert!(agent.ready(&[fixed], "").0);
}

#[test]
fn the_version_is_only_asked_for_where_there_are_versions() {
    let mut agent = Agent::new();
    let (with, without) = (agent.note("Lantern Town", "Too dark", 0.0), agent.note("Paintbox", "Too bright", 0.0));
    let id = with.split_once('/').unwrap().1;
    agent.store.change("Lantern Town", id, |note| _ = note.place.insert("version".into(), json!("0.4.12"))).unwrap();
    assert!(agent.call("read_note", json!({ "note": with })).1.contains("say in `version`"));
    assert!(!agent.call("read_note", json!({ "note": without })).1.contains("`version`"));
    let fixed = json!({ "note": with, "fix": "Added a lamp.", "why_no_after": "It's night." });
    assert!(agent.call("ready_to_check", json!({ "notes": [fixed], "version": "0.4.13" })).0);
    assert_eq!(agent.store.one("Lantern Town", id).unwrap().note.fix_version, "0.4.13");
}

#[test]
fn a_project_can_be_asked_for_by_the_name_the_person_gave_it() {
    let mut agent = Agent::new();
    let name = agent.note("Someeditor", "Too dark", 0.0);
    agent.note("Paintbox", "Too bright", 0.0);
    let mut settings = Settings::default();
    settings.call("Someeditor", "Lantern Town", agent.folder.path()).unwrap();
    settings::save(agent.folder.path(), &settings).unwrap();
    for asked in ["Lantern Town", "someeditor"] {
        let (_, list) = agent.call("list_notes", json!({ "project": asked }));
        assert!(list.starts_with("1 note.") && list.contains(&format!("`{name}`: new")), "{list}");
        assert!(list.contains("The person calls the project `Someeditor` \"Lantern Town\"."), "{list}");
        assert!(agent.call("send_plan", json!({ "project": asked, "plan": "# Rain\n\n- Look up\n" })).0, "{asked}");
    }
    assert_eq!(agent.store.plans().iter().map(|plan| plan.project.as_str()).collect::<Vec<_>>(), ["Someeditor"]);
    let (_, none) = agent.call("list_notes", json!({ "project": "Nowhere" }));
    assert!(none.contains("Paintbox, Someeditor (the person calls it Lantern Town)"), "{none}");
}

#[test]
fn a_test_plan_goes_to_the_person_and_its_results_come_back() {
    let mut agent = Agent::new();
    agent.note("Lantern Town", "Too dark", 0.0);
    fs::create_dir(agent.folder.path().join(".live")).unwrap();
    let send = |project: &str, plan: &str| agent.call("send_plan", json!({ "project": project, "plan": plan }));
    let plan = "# Rain\nBranch: feature/rain\n\n## Walk\n- Start the game: `npm run game`\n- Look at the rain\n";

    let (worked, why) = send("Lantern Village", plan);
    assert!(!worked && why.contains("Its projects: Lantern Town."), "{why}");
    let (worked, why) = send("Lantern Town", "# Rain\n\n- Look: `rain\n- Stop:\n");
    assert!(
        !worked && why.contains("isn't saved") && why.contains("- Line 3: ") && why.contains("- Line 4: "),
        "{why}"
    );
    assert!(agent.store.plans().is_empty());
    let (worked, said) = send("lantern town", plan);
    assert!(worked && said.contains("`feature-rain`") && said.contains("2 of 2"), "{said}");

    let store = &agent.store;
    store.answer_step("Lantern Town", "feature-rain", "start the game", Some((Verdict::Done, "")), true).unwrap();
    let wrong = Note { text: "It rains inside".into(), ..Note::default() };
    store.wrong_at("Lantern Town", "feature-rain", "look at the rain", &wrong, Local::now()).unwrap();
    let (worked, read) = agent.call("read_results", json!({ "project": "Lantern Town" }));
    assert!(worked && read.contains("\"It rains inside\"") && read.contains("- Look at the rain\n"), "{read}");
    let made = store.list().into_iter().find(|listed| listed.note.text == "It rains inside").unwrap();
    assert_eq!(made.note.status, Status::Claude);

    let (_, said) = send("Lantern Town", &plan.replace("the rain\n", "the rain [again: only outside now]\n"));
    assert!(said.contains("1 of 2") && agent.store.plans().len() == 1, "{said}");
    let (worked, why) = agent.call("read_results", json!({ "project": "Lantern Town", "plan": "snow" }));
    assert!(!worked && why.contains("`feature-rain`"), "{why}");
}

#[test]
fn a_plan_is_told_which_notes_it_leaves_out() {
    let mut agent = Agent::new();
    let [bench, lamp, sky, dog] = ["The bench", "The lamp", "The sky", "The dog"].map(|text| {
        let name = agent.note("Town", text, 0.0);
        name.strip_prefix("Town/").unwrap().to_string()
    });
    let fixed = |id: &str, branch: &str| {
        let with = json!({ "note": format!("Town/{id}"), "fix": "Moved.", "why_no_after": "It's a sound." });
        let (worked, said) = agent.ready(&[with], branch);
        assert!(worked, "{said}");
        said
    };
    assert!(!fixed(&bench, "feature/rain").contains("test plan"));
    fixed(&sky, "feature/snow");
    let plan = format!("# Rain\nBranch: feature/rain\n\n- Run Tools > Town > Walk\n- Look at the dog [note: {dog}]\n");
    let (_, said) = agent.call("send_plan", json!({ "project": "Town", "plan": plan }));
    assert!(
        said.contains(&format!("- `{bench}`: The bench")) && !said.contains(&sky) && !said.contains(&lamp),
        "{said}"
    );
    assert!(
        said.contains(&format!("what you changed for `{dog}` yet")) && said.contains("take \"Run Tools > Town"),
        "{said}"
    );

    let said = fixed(&lamp, "feature/rain");
    assert!(said.contains("`feature-rain`") && said.contains(&format!("`[note: {lamp}]`")), "{said}");
    fixed(&dog, "feature/rain");
    let plan = format!(
        "# Rain\nBranch: feature/rain\n\n- Look around [note: {bench}, {lamp}]\n  Menu: Tools > Town > Walk\n\
         - Look at the dog [note: {dog}]\n"
    );
    let (_, said) = agent.call("send_plan", json!({ "project": "Town", "plan": plan }));
    assert!(said.contains("3 of 3") && said.ends_with("how it went."), "{said}");
}

#[test]
fn many_notes_are_ready_in_one_call_and_a_mistake_in_one_is_only_its_own() {
    let mut agent = Agent::new();
    let names: Vec<_> = (0..57).map(|at| agent.note("Town", &format!("Number {at}"), 0.0)).collect();
    let closed = names[3].split_once('/').unwrap().1;
    agent.store.close("Town", closed).unwrap();
    let plan = format!("# Rain\nBranch: rain\n\n- Look [note: {}]\n", names[0].split_once('/').unwrap().1);
    assert!(agent.call("send_plan", json!({ "project": "Town", "plan": plan })).0);
    let fixed = |name: &str| json!({ "note": name, "fix": "Moved it.", "why_no_after": "It's a sound." });
    let mut notes: Vec<_> = names.iter().map(|name| fixed(name)).collect();
    notes[1]["why_no_after"] = json!("");
    notes.extend([fixed("Town/missing"), fixed(&names[5])]);

    let (worked, said) = agent.ready(&notes, "rain");
    assert!(worked && said.starts_with("4 of the 59 notes aren't saved."), "{said}");
    for (name, why) in [
        (&names[1], "Show the fix"),
        (&names[3], "The person already marked this note fixed"),
        (&"Town/missing".to_string(), "There's no note called"),
        (&names[5], "This note is in the call twice"),
    ] {
        assert!(said.contains(&format!("\n- `{name}`: {why}")), "{name}\n\n{said}");
    }
    assert!(said.contains("55 notes are now under Check this"), "{said}");
    // The plan has one of them.
    assert_eq!(said.matches("`[note: ").count(), 54, "{said}");
    let count = |status| agent.store.list().iter().filter(|it| it.note.status == status).count();
    assert_eq!((count(Status::Check), count(Status::New), count(Status::Fixed)), (55, 1, 1));
    let listed = agent.store.list().remove(0).note;
    assert_eq!((listed.fix.as_str(), listed.fix_branch.as_str()), ("Moved it.", "rain"));

    let (worked, why) = agent.ready(&notes[57..], "");
    assert!(worked && why.contains("1 of the 2 notes"), "{why}");
    let (worked, why) = agent.ready(&[fixed("a"), fixed("b")], "");
    assert!(!worked && why.starts_with("None of the 2 notes") && why.contains("\n- `b`: "), "{why}");
    assert!(!agent.ready(&[], "").0);
}

#[test]
fn an_agent_is_told_which_answers_a_plan_lost_and_how_to_keep_them() {
    let mut agent = Agent::new();
    agent.note("Town", "Too dark", 0.0);
    let send = |steps: &str| {
        let plan = format!("# Rain\nBranch: rain\n\n{steps}\n");
        agent.call("send_plan", json!({ "project": "Town", "plan": plan })).1
    };
    send("- Press [E] at the well\n- The lamps come on [id: lamps]\n- Look\n- Stop here");
    for key in ["press [e] at the well", "lamps", "look"] {
        agent.store.answer_step("Town", "rain", key, Some((Verdict::Done, "")), true).unwrap();
    }
    let said = send("- Talk at the well\n- The lamps go on [id: lamps]\n- Look\n- Stop there");
    assert!(said.contains("2 of 4") && said.ends_with("\n- [id: press [e] at the well]"), "{said}");
    let said = send("- Talk at the well [id: press [e] at the well]\n- The lamps go on [id: lamps]\n- Look");
    assert!(said.contains("0 of 3") && !said.contains("[id:"), "{said}");
}

#[test]
fn a_copied_message_has_a_path_and_that_works_too() {
    let mut agent = Agent::new();
    let name = agent.note("Town", "Hi", 10.0);
    let folder = agent.folder.path().join(name.replace('/', std::path::MAIN_SEPARATOR_STR));
    for path in [folder.join("note.md"), folder.clone()] {
        let (worked, read) = agent.call("read_note", json!({ "note": path }));
        assert!(worked && read.contains(&format!("Note: `{name}`")), "{read}");
        assert!(read.contains("still being saved") && read.contains("`after_video`"), "{read}");
    }
}

#[test]
fn a_name_is_enough_without_its_project_if_only_one_has_it() {
    let mut agent = Agent::new();
    let name = agent.note("Town", "Hi", 0.0);
    let id = name.split_once('/').unwrap().1;
    assert!(agent.call("read_note", json!({ "note": id })).1.contains(&format!("Note: `{name}`")));
    let same = agent.folder.path().join("Village").join(id);
    fs::create_dir_all(&same).unwrap();
    fs::copy(agent.store.folder("Town", id).unwrap().join("note.json"), same.join("note.json")).unwrap();
    assert!(!agent.call("read_note", json!({ "note": id })).0);
    assert!(agent.call("read_note", json!({ "note": name })).0);
}

#[test]
fn nothing_else_in_the_folder_can_be_reached() {
    let mut agent = Agent::new();
    agent.note("Town", "Hi", 0.0);
    fs::write(agent.folder.path().join("settings.json"), "{}").unwrap();
    for named in ["", "Town", "../Town", "Town/..", "settings.json", "Town/missing", r"C:\Windows", "/etc/passwd"] {
        let (worked, why) = agent.call("read_note", json!({ "note": named }));
        assert!(!worked && why.starts_with("There's no note called"), "{named}: {why}");
    }
}

#[test]
fn a_long_list_comes_in_parts_and_a_broken_note_is_in_it() {
    let mut agent = Agent::new();
    for number in 1..=32 {
        agent.note("Town", &format!("Number {number} {}", "word ".repeat(80)), 0.0);
    }
    let (_, first) = agent.call("list_notes", json!({}));
    assert!(first.starts_with("Notes 1 to 30 of 32") && first.contains("2 more: ask again with `skip` 30"), "{first}");
    assert!(first.contains("Number 32") && !first.contains("Number 2 ") && first.contains('…'));
    let (_, rest) = agent.call("list_notes", json!({ "skip": 30 }));
    assert!(rest.starts_with("Notes 31 to 32 of 32") && rest.contains("Number 1 "), "{rest}");
    let broken = agent.store.list().remove(0).folder;
    fs::write(broken.join("note.json"), "{").unwrap();
    assert!(agent.call("list_notes", json!({})).1.contains("its file can't be read"));
}

#[test]
fn the_settings_can_say_who_asked_last() {
    let agent = Agent::new();
    agent.call("list_notes", json!({}));
    assert_eq!(Asked::all(agent.folder.path())[0].by, "claude-code");
}

#[test]
fn an_agent_labels_the_notes_with_the_parts_there_are() {
    let mut agent = Agent::new();
    let lamp = agent.note("Town", "The lamp shines through the wall", 0.0);
    let bag = agent.note("Town", "It stutters when I open the bag", 0.0);
    let other = agent.note("Paintbox", "The list jumps", 0.0);
    let (_, all) = agent.call("list_notes", json!({ "project": "Town" }));
    assert!(all.contains("`label_notes`, all in one call. `Town` has no parts yet"), "{all}");
    let label = |note: &str, kind: &str, part: &str| json!({ "notes": [{ "note": note, "kind": kind, "part": part }] });

    let (worked, why) = agent.call("label_notes", label(&lamp, "look", "lamps"));
    assert!(!worked && why.contains("\"Lamps\" isn't one of the project's parts, which are: none yet"), "{why}");
    let mut both = json!({ "notes": [
        { "note": lamp, "kind": "look", "part": "Lamps" }, { "note": bag, "kind": "speed", "part": "bag" } ] });
    both["new_parts"] = json!(["Lamps", "Bag"]);
    assert_eq!(agent.call("label_notes", both), (true, "2 notes are labelled.".into()));
    let (_, all) = agent.call("list_notes", json!({ "project": "Town" }));
    assert!(all.contains("new, labels: speed and Bag") && !all.contains("label_notes"), "{all}");
    let (_, slow) = agent.call("list_notes", json!({ "kind": "speed", "part": "bags" }));
    assert!(slow.starts_with("1 note.") && slow.contains(&bag), "{slow}");

    // The same thing said in another way is the same part, and a new one has to be asked for.
    assert!(agent.call("label_notes", label(&bag, "behaviour", "LAMP")).0);
    let (_, all) = agent.call("list_notes", json!({ "part": "Lamps" }));
    assert!(all.starts_with("2 notes") && all.contains("labels: behaviour and Lamps"), "{all}");
    let (worked, why) = agent.call("label_notes", label(&bag, "look", "Street lights"));
    assert!(!worked && why.contains("which are: Lamps.") && why.contains("`new_parts`"), "{why}");
    assert!(!agent.call("label_notes", label(&bag, "ugly", "Lamps")).0);

    // Another project has its own, and what the person chose stays.
    let (_, read) = agent.call("read_note", json!({ "note": other }));
    assert!(read.contains("## It has no labels yet") && read.contains("`Paintbox` has no parts yet"), "{read}");
    let (project, id) = lamp.split_once('/').unwrap();
    agent.store.label(project, id, "idea", "Lamps").unwrap();
    let (worked, words) = agent.call("label_notes", label(&lamp, "look", "Lamps"));
    assert!(worked && words.contains("The person chose the labels of 1"), "{words}");
    assert_eq!(agent.store.one(project, id).unwrap().note.kind, "idea");
}
