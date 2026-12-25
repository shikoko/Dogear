//! The cloud copy's tools, one message at a time, and Dogear doing the same afterwards.

use std::fs;

use chrono::Local;
use serde_json::json;

use super::*;
use crate::note::{Note, Status};
use crate::plan_answers::Verdict;
use crate::plan_change::Change;

const PNG: &[u8] = b"\x89PNG\r\n\x1a\n...";

/// The same note on the person's computer and in the cloud copy.
struct Both {
    folder: tempfile::TempDir,
    pc: Store,
    there: Store,
    id: String,
}

impl Both {
    fn new() -> Self {
        let folder = tempfile::tempdir().unwrap();
        let (pc, there) = (Store::new(folder.path().join("pc")), Store::new(folder.path().join("cloud/notes")));
        let note = Note { text: "The door is stuck".into(), picture: "picture.png".into(), ..Note::default() };
        let made = pc.create("Town", &note, Local::now()).unwrap();
        let copy = there.root().join("Town").join(&made.id);
        fs::create_dir_all(&copy).unwrap();
        fs::copy(made.folder.join("note.json"), copy.join("note.json")).unwrap();
        Self { folder, pc, there, id: made.id }
    }

    fn ask(&self, method: &str, with: &Value) -> Reply {
        let picture = |name: &str| format!("Town/{}/{name}", self.id);
        let files = BTreeMap::from([(picture("picture.png"), 14_000_000), (picture("picture.png.small.jpg"), 200_000)]);
        let message = json!({ "jsonrpc": "2.0", "id": 7, "method": method, "params": with });
        let coming = BTreeMap::from([
            ("fresh-1.png".to_string(), (Utc::now() + TimeDelta::minutes(5)).timestamp_millis()),
            ("fresh-2.png".to_string(), 1_798_172_760_000),
        ]);
        let question = Question { message, code: "c0de".into(), fresh: "fresh".into(), files, coming };
        answer(self.there.root().to_path_buf(), question).unwrap()
    }

    /// Whether it worked, what it said, and all of the reply.
    fn call(&self, tool: &str, with: &Value) -> (bool, String, Reply) {
        let reply = self.ask("tools/call", &json!({ "name": tool, "arguments": with }));
        let result = &reply.answer.as_ref().unwrap()["result"];
        let text = result["content"][0]["text"].as_str().unwrap_or_default().to_string();
        (result["isError"] != json!(true) && !result.is_null(), text, reply)
    }

    fn catch_up(&self, reply: &Reply) {
        for done in &reply.done {
            self.pc.catch_up(done, &self.folder.path().join("cloud/sent")).unwrap();
        }
    }
}

#[test]
fn an_agent_starts_there_as_anywhere_and_is_told_what_is_different() {
    let both = Both::new();
    let start =
        json!({ "protocolVersion": "2025-11-25", "capabilities": {}, "clientInfo": { "name": "a", "version": "1" } });
    let told = both.ask("initialize", &start).answer.unwrap()["result"]["instructions"].to_string();
    assert!(
        told.contains("copy of them in the cloud") && told.contains("`get_files`") && !told.contains("folder it names")
    );
    let answer = both.ask("tools/list", &json!({})).answer.unwrap();
    let tools = answer["result"]["tools"].as_array().unwrap();
    assert_eq!(tools.len(), 10);
    assert!(!answer.to_string().contains("full path"), "{answer:#}");
    // Something that isn't a question has no answer.
    let message = json!({ "jsonrpc": "2.0", "method": "notifications/initialized" });
    let question =
        Question { message, code: "a".into(), fresh: "b".into(), files: BTreeMap::new(), coming: BTreeMap::new() };
    assert!(super::answer(both.there.root().to_path_buf(), question).unwrap().answer.is_none());
}

#[test]
fn a_note_is_read_there_and_then_its_with_claude_here_too() {
    let both = Both::new();
    let (worked, page, reply) = both.call("read_note", &json!({ "note": both.id }));
    assert!(worked && page.contains("Files for `get_files`: picture.png (13.4 MB)"), "{page}");
    assert!(!page.contains("Folder:") && !page.contains("small.jpg") && page.contains("> The door is stuck"));
    assert_eq!(reply.done.len(), 1);
    both.catch_up(&reply);
    assert_eq!(both.pc.one("Town", &both.id).unwrap().note.status, Status::Claude);
    // Reading it again is nothing new.
    assert!(both.call("read_note", &json!({ "note": both.id })).2.done.is_empty());
}

#[test]
fn pictures_and_files_have_a_stand_in() {
    let both = Both::new();
    let (_, _, reply) = both.call("see_pictures", &json!({ "note": both.id }));
    let shown = &reply.answer.unwrap()["result"]["content"][1];
    assert_eq!((shown["data"].as_str(), shown["mimeType"].as_str()), (Some("c0de-0-"), Some("image/jpeg")));
    let small = format!("Town/{}/picture.png.small.jpg", both.id);
    assert_eq!(reply.wanted, [Wanted::Picture { path: small }]);
    let (_, words, reply) = both.call("get_files", &json!({ "note": both.id }));
    assert!(words.ends_with("- `picture.png` (13.4 MB): c0de-0-"), "{words}");
    assert_eq!(reply.wanted, [Wanted::Link { path: format!("Town/{}/picture.png", both.id) }]);
    for name in ["clip.mp4", "../picture.png", "note.json", "picture.png.small.jpg"] {
        let (worked, words, _) = both.call("get_files", &json!({ "note": both.id, "files": [name] }));
        assert!(!worked && words.contains("There's no file"), "{words}");
    }
}

#[test]
fn a_fix_is_sent_with_its_picture_and_dogear_has_it_too() {
    let both = Both::new();
    both.catch_up(&both.call("read_note", &json!({ "note": both.id })).2);
    let (_, words, reply) = both.call("send_files", &json!({ "files": [{ "name": "My (door).PNG", "size": 11 }] }));
    assert!(words.contains("My (door).PNG as `fresh-0-my-door.png`") && words.contains("\"c0de-0-\""), "{words}");
    let day = (Utc::now() + TimeDelta::hours(24)).format("The files stay here until %Y-%m-%d ").to_string();
    assert!(words.contains(&day), "{words}");
    assert_eq!(reply.wanted, [Wanted::Room { name: "fresh-0-my-door.png".into(), size: 11 }]);
    for file in [json!({ "name": "a.exe", "size": 9 }), json!({ "name": "a.mp4", "size": 60_000_000 })] {
        assert!(!both.call("send_files", &json!({ "files": [file] })).0);
    }
    let fixed = json!({ "notes": [{ "note": both.id, "fix": "Moved the bench", "after_picture": "fresh-0.png" }] });
    let (worked, words, _) = both.call("ready_to_check", &fixed);
    assert!(!worked && words.contains("`send_files`"), "{words}");
    let sent = both.folder.path().join("cloud/sent");
    fs::create_dir_all(&sent).unwrap();
    fs::write(sent.join("fresh-0.png"), PNG).unwrap();
    let (worked, words, reply) = both.call("ready_to_check", &fixed);
    assert!(worked, "{words}");
    let Done::Ready { answer, .. } = &reply.done[0] else { panic!("{:?}", reply.done) };
    assert_eq!(answer.picture, "fresh-0.png");
    both.catch_up(&reply);
    let listed = both.pc.one("Town", &both.id).unwrap();
    assert_eq!((listed.note.status, listed.note.fix.as_str()), (Status::Check, "Moved the bench"));
    assert_eq!(fs::read(listed.folder.join("fix.png")).unwrap(), PNG);
}

#[test]
fn each_reason_a_file_isnt_there_has_its_own_words() {
    let both = Both::new();
    let sent = both.folder.path().join("cloud/sent");
    fs::create_dir_all(&sent).unwrap();
    fs::write(sent.join("fresh-3.mp4"), crate::after::tests::mp4(b"hvc1", 100)).unwrap();
    for (name, why) in [
        ("fresh-1.png", "\"fresh-1.png\" hasn't come yet. Send it with its link, which works until "),
        ("fresh-2.png", "\"fresh-2.png\" never came, and its link stopped working at 04:26 UTC."),
        ("fresh-9.png", "There's no file called \"fresh-9.png\" here."),
        ("../notes/settings.json", "There's no file called"),
    ] {
        let fixed = json!({ "notes": [{ "note": both.id, "fix": "Moved the bench", "after_picture": name }] });
        let (worked, words, reply) = both.call("ready_to_check", &fixed);
        assert!(!worked && words.starts_with(why) && reply.done.is_empty(), "{words}");
    }
    let fixed = json!({ "notes": [{ "note": both.id, "fix": "Moved the bench", "after_video": "`fresh-3.mp4`" }] });
    let (_, words, _) = both.call("ready_to_check", &fixed);
    assert!(words.starts_with("Dogear can't play \"fresh-3.mp4\": its video isn't H.264"), "{words}");
}

#[test]
fn what_a_file_is_called_fits_in_its_name() {
    for (name, called) in [
        ("The Well.mp4", "-the-well"),
        ("../a/b.png", "-b"),
        ("Брунар.png", ""),
        (".png", "-png"),
        (&format!("{} b.png", "a".repeat(39)), &format!("-{}", "a".repeat(39))),
    ] {
        assert_eq!(short(name), called, "{name}");
    }
}

#[test]
fn a_plan_sent_there_is_here_and_its_answers_are_known() {
    let both = Both::new();
    let plan = json!({ "project": "town", "plan": "# Rain\n\n- Look up\n- Look down\n" });
    let (worked, words, reply) = both.call("send_plan", &plan);
    assert!(worked, "{words}");
    both.catch_up(&reply);
    let (here, there) = (both.pc.plans().remove(0), both.there.plans().remove(0));
    assert_eq!(here.name, there.name);
    let key = here.plan.steps().next().unwrap().key.clone();
    for store in [&both.pc, &both.there] {
        store.answer_step("Town", &here.name, &key, Some((Verdict::Done, "")), true).unwrap();
    }
    let (worked, words, reply) = both.call("read_results", &json!({ "project": "Town" }));
    assert!(worked && words.contains("Done: Look up"), "{words}");
    both.catch_up(&reply);
    assert!(both.pc.plan("Town", &here.name).unwrap().answers[&key].told);
    // The new note is with the agent now, as it says when it reads the results.
    assert_eq!(both.pc.one("Town", &both.id).unwrap().note.status, both.there.list()[0].note.status);
}

#[test]
fn steps_changed_there_change_in_the_plan_thats_here() {
    let both = Both::new();
    let plan = json!({ "project": "town", "plan": "# Rain\n\n- Look up [id: up]\n- Look down [id: down]\n" });
    both.catch_up(&both.call("send_plan", &plan).2);
    let name = both.pc.plans().remove(0).name;
    both.pc.answer_step("Town", &name, "up", Some((Verdict::Done, "")), true).unwrap();
    // Another agent changed it here meanwhile.
    let own = json!([{ "action": "remove", "id": "down" }]);
    let own: Vec<Change> = serde_json::from_value(own).unwrap();
    both.pc.change_plan("Town", &name, &own, true).unwrap();
    let change = |changes: Value| {
        let (worked, words, reply) =
            both.call("change_plan", &json!({ "project": "Town", "plan": name, "changes": changes }));
        assert!(worked, "{words}");
        // As it's kept in between.
        let done: Done = serde_json::from_str(&serde_json::to_string(&reply.done[0]).unwrap()).unwrap();
        both.pc.catch_up(&done, both.folder.path()).unwrap();
    };
    let steps = |store: &Store| {
        let plan = store.plan("Town", &name).unwrap();
        plan.plan.steps().map(|step| (step.key.clone(), step.text.clone())).collect::<Vec<_>>()
    };
    let there = |key: &str, text: &str| (key.to_string(), text.to_string());
    change(json!([
        { "action": "replace", "id": "up", "step": "- Look at the sky" },
        { "action": "add", "after": "up", "step": "- Look back [id: back]" },
    ]));
    assert_eq!(steps(&both.pc), [there("up", "Look at the sky"), there("back", "Look back")]);
    assert!(both.pc.plan("Town", &name).unwrap().answers.contains_key("up"));
    // What isn't here any more can't be changed, and that stops nothing.
    change(json!([{ "action": "replace", "id": "down", "step": "- Look at the ground" }]));
    assert_eq!((steps(&both.pc).len(), steps(&both.there).len()), (2, 3));
}
