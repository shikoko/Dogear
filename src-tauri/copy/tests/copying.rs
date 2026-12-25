//! Copies made-up notes to the real server, which runs on this computer (cloud/tests/serve.ts), and works on them there
//! as an AI does. It needs Node, and the server from `npm run cloud:build`. Without the server there's nothing to test.

#![allow(clippy::unwrap_used, reason = "a test may stop where it fails")]

use std::fs;
use std::io::{BufRead, BufReader, Write};
use std::path::Path;
use std::process::{Child, Command, Stdio};

use chrono::Local;
use dogear_copy::cloudflare::Cloudflare;
use dogear_copy::round::{Copying, Standing};
use dogear_copy::server::Server;
use dogear_copy::turn_off;
use dogear_copy::update::{Place, Updated};
use dogear_copy::version::{can_set_up, version};
use dogear_copy::what::{Amount, amounts};
use dogear_notes::note::{Note, Status};
use dogear_notes::runs::{Run, State};
use dogear_notes::settings::Settings;
use dogear_notes::store::Store;
use image::{Rgb, RgbImage};
use serde_json::{Value, json};

/// The server, an AI that's let in, and a stand-in for Cloudflare.
struct There {
    node: Child,
    lines: BufReader<std::process::ChildStdout>,
    places: Value,
}

impl There {
    /// None if the server wasn't built.
    fn start() -> Option<Self> {
        if !can_set_up() {
            eprintln!("Nothing is tested, as the server isn't built: npm run cloud:build");
            return None;
        }
        let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
        let mut node = Command::new("node")
            .args(["--disable-warning=ExperimentalWarning", "cloud/tests/serve.ts"])
            .current_dir(root)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()
            .unwrap();
        let lines = BufReader::new(node.stdout.take().unwrap());
        let mut there = Self { node, lines, places: Value::Null };
        there.places = there.next();
        Some(there)
    }

    fn next(&mut self) -> Value {
        let mut line = String::new();
        self.lines.read_line(&mut line).unwrap();
        serde_json::from_str(&line).unwrap()
    }

    fn say(&mut self, what: &Value) -> Value {
        writeln!(self.node.stdin.as_mut().unwrap(), "{what}").unwrap();
        self.next()
    }

    /// What a tool says to the AI.
    fn ai(&mut self, tool: &str, with: &Value) -> String {
        let said = self.say(&json!({ "tool": tool, "with": with }));
        assert_eq!(said["worked"], true, "{said}");
        said["text"].as_str().unwrap().into()
    }

    fn place(&self, name: &str) -> &str {
        self.places[name].as_str().unwrap()
    }

    fn copying(&self) -> Copying {
        Copying::new(Server::new(self.place("address"), self.place("secret")).unwrap())
    }
}

impl Drop for There {
    fn drop(&mut self) {
        drop(self.node.stdin.take());
        let _ = self.node.wait();
    }
}

struct Here {
    folder: tempfile::TempDir,
    store: Store,
}

impl Here {
    fn new() -> Self {
        let folder = tempfile::tempdir().unwrap();
        let store = Store::new(folder.path().into());
        Self { folder, store }
    }

    fn note(&self, project: &str, text: &str) -> String {
        let note = Note { text: text.into(), picture: "picture.png".into(), ..Note::default() };
        let listed = self.store.create(project, &note, Local::now()).unwrap();
        picture(&listed.folder.join("picture.png"), 1);
        listed.id
    }

    fn status(&self, id: &str) -> (Status, bool) {
        let note = self.store.one("Town", id).unwrap().note;
        (note.status, note.unread)
    }

    fn round(&self, copying: &mut Copying, projects: &[&str]) -> Standing {
        let projects: Vec<_> = projects.iter().map(ToString::to_string).collect();
        copying.round(&self.store, &Settings::default(), &projects, &mut |_| true).unwrap()
    }
}

/// One that hardly gets smaller as a file, like a real one.
fn picture(to: &Path, seed: u32) {
    let noise = |x: u32, y: u32| (x.wrapping_mul(7919) ^ y.wrapping_mul(104_729) ^ seed).wrapping_mul(2_654_435_761);
    let picture = RgbImage::from_fn(300, 200, |x, y| {
        let [a, b, c, _] = noise(x, y).to_be_bytes();
        Rgb([a, b, c])
    });
    picture.save(to).unwrap();
}

/// Sends a picture as an AI does, and gives the name it has there.
fn send(there: &mut There, picture: &Path) -> String {
    let bytes = fs::read(picture).unwrap();
    let words = there.ai("send_files", &json!({ "files": [{ "name": "after.png", "size": bytes.len() }] }));
    let link = words.split(['"', '\'', ' ', '\n', '`']).find(|word| word.starts_with("http")).unwrap();
    let answer = reqwest::blocking::Client::new().put(link).body(bytes).send().unwrap();
    assert!(answer.status().is_success(), "{}", answer.status());
    words
        .split('`')
        .find(|word| Path::new(word).extension().is_some_and(|it| it == "png") && *word != "after.png")
        .unwrap()
        .into()
}

#[test]
fn only_what_you_turned_on_goes_there_and_answers_come_back() {
    let Some(mut there) = There::start() else { return };
    let here = Here::new();
    let (door, lamp) = (here.note("Town", "The door is stuck"), here.note("Town", "The lamp is too bright"));
    here.note("Diary", "Nobody's business");
    let mut copying = there.copying();

    assert_eq!(here.round(&mut copying, &[]).used, 0);
    let first = here.round(&mut copying, &["Town"]);
    let list = there.ai("list_notes", &json!({}));
    assert!(list.contains("The door is stuck") && !list.contains("Diary") && !list.contains("Nobody"), "{list}");
    let sizes: u64 = [&door, &lamp]
        .iter()
        .map(|id| fs::metadata(here.store.folder("Town", id).unwrap().join("picture.png")).unwrap().len())
        .sum();
    // The pictures as they are, and smaller ones to look at.
    assert!(first.used > sizes && first.used < sizes * 2 && first.waiting == 0, "{first:?} {sizes}");
    assert_eq!(first.asked, None);

    for id in [&door, &lamp] {
        there.ai("read_note", &json!({ "note": format!("Town/{id}") }));
    }
    let read = here.round(&mut copying, &["Town"]);
    assert_eq!((here.status(&door), here.status(&lamp)), ((Status::Claude, false), (Status::Claude, false)));
    assert_eq!((read.used, read.asked.unwrap().by.contains("Claude")), (first.used, true));

    // It answers both, and you've said more about one of them since.
    here.store.add("Town", &lamp, "Only at night", Local::now()).unwrap();
    let after = here.folder.path().join("after.png");
    picture(&after, 2);
    let name = send(&mut there, &after);
    let fixed = |id: &str| json!({ "note": format!("Town/{id}"), "fix": "Put right", "after_picture": name });
    there.ai("ready_to_check", &json!({ "notes": [fixed(&door)] }));
    let name = send(&mut there, &after);
    let fixed = json!({ "note": format!("Town/{lamp}"), "fix": "Darker", "after_picture": name });
    there.ai("ready_to_check", &json!({ "notes": [fixed] }));
    let answered = here.round(&mut copying, &["Town"]);
    assert_eq!((here.status(&door), here.status(&lamp)), ((Status::Check, false), (Status::Claude, true)));
    let folder = here.store.folder("Town", &door).unwrap();
    assert_eq!(fs::read(folder.join("fix.png")).unwrap(), fs::read(&after).unwrap());
    assert!(!here.folder.path().join(".from-the-cloud").exists());
    // The picture for the note that's yours again is gone, and the other one is there once, and smaller.
    let size = fs::metadata(&after).unwrap().len();
    assert!(answered.used > first.used + size && answered.used < first.used + size * 2, "{answered:?} {first:?}");
    assert!(there.ai("list_notes", &json!({})).contains(&lamp));
    assert!(there.ai("read_note", &json!({ "note": format!("Town/{lamp}") })).contains("Only at night"));

    // Fixed is gone from there, and so is a project that's turned off.
    here.store.close("Town", &door).unwrap();
    let left = here.round(&mut copying, &["Town"]);
    assert_eq!(left.used, first.used / 2);
    assert_eq!(here.round(&mut copying, &[]).used, 0);
    assert_eq!(there.ai("list_notes", &json!({})), "There are no notes to do.");
}

#[test]
fn a_picture_of_several_fixes_is_sent_once_and_every_note_has_it() {
    let Some(mut there) = There::start() else { return };
    let here = Here::new();
    let notes = ["The door is stuck", "The door is green", "The door creaks"].map(|text| here.note("Town", text));
    let mut copying = there.copying();
    let first = here.round(&mut copying, &["Town"]);
    let after = here.folder.path().join("after.png");
    picture(&after, 2);
    let name = send(&mut there, &after);
    let fixed = |id: &String| json!({ "note": format!("Town/{id}"), "fix": "Another door", "after_picture": name });
    there.ai("ready_to_check", &json!({ "notes": notes[..2].iter().map(fixed).collect::<Vec<_>>() }));
    let answered = here.round(&mut copying, &["Town"]);
    let has = |id: &String| fs::read(here.store.folder("Town", id).unwrap().join("fix.png")).ok();
    let picture = fs::read(&after).ok();
    assert_eq!((has(&notes[0]), has(&notes[1]), has(&notes[2])), (picture.clone(), picture.clone(), None));

    // One is fixed, and the picture is still there for another.
    here.store.close("Town", &notes[0]).unwrap();
    here.round(&mut copying, &["Town"]);
    there.ai("ready_to_check", &json!({ "notes": [fixed(&notes[2])] }));
    let last = here.round(&mut copying, &["Town"]);
    assert_eq!(has(&notes[2]), picture);
    // The fixed note took its own picture and a small copy of this one with it, and the third note has another small one.
    assert_eq!(last.used + first.used / 3, answered.used);
}

#[test]
fn how_a_plans_command_went_is_there_without_all_it_printed() {
    let Some(mut there) = There::start() else { return };
    let here = Here::new();
    let plan =
        here.store.add_plan("Town", "# Rain\n\n- Build [id: build]\n  Run: npm run build", Local::now()).unwrap();
    let run = Run { step: "build".into(), command: "npm run build".into(), ..Run::default() };
    let (run, mut file) = here.store.start_run("Town", &plan.name, run).unwrap();
    let lines: Vec<_> = (1..=100).map(|it| format!("line {it}")).collect();
    file.write_all(lines.join("\n").as_bytes()).unwrap();
    let failed = Run { state: State::Failed, code: Some(2), lines: 100, errors: vec![40], ..run };
    here.store.end_run("Town", &plan.name, &failed).unwrap();

    here.round(&mut there.copying(), &["Town"]);
    let results = there.ai("read_results", &json!({ "project": "Town", "plan": plan.name }));
    assert!(results.contains("`npm run build` failed after 0 s, with code 2"), "{results}");
    assert!(results.contains("line 40: line 40") && results.contains("line 100"), "{results}");
    assert!(results.contains("All of it is on the person's PC.") && !results.contains("line 50"), "{results}");
}

#[test]
fn a_dogear_that_was_closed_sends_nothing_twice() {
    let Some(there) = There::start() else { return };
    let here = Here::new();
    here.note("Town", "The door is stuck");
    let used = here.round(&mut there.copying(), &["Town"]).used;
    let mut sent = Vec::new();
    let mut again = there.copying();
    let standing = again
        .round(&here.store, &Settings::default(), &["Town".into()], &mut |left| {
            sent.push(left);
            true
        })
        .unwrap();
    assert_eq!((standing.used, sent), (used, vec![0]));
}

#[test]
fn what_doesnt_fit_waits_and_the_rest_goes() {
    let Some(mut there) = There::start() else { return };
    let here = Here::new();
    here.note("Town", "The door is stuck");
    let big = here.note("Town", "The whole evening");
    let clip = here.store.folder("Town", &big).unwrap().join("clip.mp4");
    // It takes no room on the disk.
    fs::File::create(clip).unwrap().set_len(9_100_000_000).unwrap();
    here.store.change("Town", &big, |note| note.clip = "clip.mp4".into()).unwrap();
    let standing = here.round(&mut there.copying(), &["Town"]);
    assert_eq!(standing.waiting, 1);
    let list = there.ai("list_notes", &json!({}));
    assert!(list.contains("The door is stuck") && !list.contains("evening"), "{list}");
    let town = amounts(&here.store).remove("Town").unwrap();
    assert!(town.notes == 2 && town.size > 9_100_000_000, "{town:?}");
    assert_ne!(town, Amount::default());
}

#[test]
fn it_sets_itself_up_and_takes_everything_away_again() {
    let Some(mut there) = There::start() else { return };
    let api = there.place("api").to_string();
    let wrong = Cloudflare::at(&api, "not-the-key").unwrap().set_up(&mut |_| ()).err().unwrap();
    assert!(wrong.to_string().contains("doesn't take this key"), "{wrong}");
    let cloudflare = Cloudflare::at(&api, &format!(" {}\n", there.place("key"))).unwrap();

    // If something goes wrong halfway, nothing is left behind.
    there.say(&json!({ "fail": "/scripts/" }));
    assert!(cloudflare.set_up(&mut |_| ()).is_err());
    let empty = there.say(&json!({ "fail": "" }));
    assert_eq!((&empty["buckets"], &empty["servers"]), (&json!([]), &json!([])), "{empty}");

    let mut steps = Vec::new();
    let (made, secrets) = cloudflare.set_up(&mut |step| steps.push(step.to_string())).unwrap();
    assert_eq!(steps.len(), 3);
    let state = there.say(&json!({}));
    assert_eq!((&state["buckets"], &state["servers"]), (&json!([made.name]), &json!([made.name])), "{state}");
    assert!(made.address.starts_with(&format!("{api}/{}.notes-", made.name)), "{}", made.address);
    let server = || secrets.server(&made).unwrap();
    let news = server().news().unwrap();
    assert_eq!((news.used, news.version), (0, version()));
    // Files go to the storage with links that the server signs with the same key.
    let here = Here::new();
    here.note("Town", "The door is stuck");
    assert!(here.round(&mut Copying::new(server()), &["Town"]).used > 0);

    cloudflare.update(&made, &secrets).unwrap();
    let server = server();
    // Without its key, the server can still delete the notes.
    let without = Cloudflare::at(&api, "deleted").unwrap();
    let left = turn_off(&server, &without, &made).unwrap();
    assert!(left.contains(&made.name) && server.news().unwrap().used == 0, "{left}");
    assert_eq!(turn_off(&server, &cloudflare, &made).unwrap(), "");
    // Again, as if you had deleted it there yourself.
    assert_eq!(turn_off(&server, &cloudflare, &made).unwrap(), "");
    assert!(turn_off(&server, &without, &made).unwrap().contains("Delete it in your Cloudflare account"));
    let state = there.say(&json!({}));
    assert_eq!((&state["buckets"], &state["signIns"], &state["servers"]), (&json!([]), &json!([]), &json!([])));
}

#[test]
fn github_puts_a_newer_server_there_and_the_rest_stays() {
    let Some(mut there) = There::start() else { return };
    let api = there.place("api").to_string();
    let cloudflare = Cloudflare::at(&api, there.place("key")).unwrap();
    let (made, secrets) = cloudflare.set_up(&mut |_| ()).unwrap();
    let here = Here::new();
    here.note("Town", "The door is stuck");
    let server = || secrets.server(&made).unwrap();
    here.round(&mut Copying::new(server()), &["Town"]);
    let (news, have, given) = (server().news().unwrap(), server().have().unwrap(), there.say(&json!({})));
    assert_eq!(have.len(), 4, "{have:?}");

    let place = Place::find(&format!("https://dash.example/{}/view/{}/production", there.place("account"), made.name));
    let place = place.unwrap();
    // One from before versions had a time.
    there.say(&json!({ "version": "abcdef012345" }));
    assert_eq!(cloudflare.update_at(&place).unwrap(), Updated::Yes);
    let now = server().news().unwrap();
    assert_eq!((now.version, now.used, now.revision), (version(), news.used, news.revision));
    assert_eq!(server().have().unwrap(), have);
    // It has all that Dogear gives it, and the same.
    assert_eq!(there.say(&json!({}))["metadata"]["bindings"], given["metadata"]["bindings"]);

    // A newer one stays, and so does one that lacks something.
    there.say(&json!({ "version": "99999999999-abcdef012345" }));
    assert_eq!(cloudflare.update_at(&place).unwrap(), Updated::No);
    there.say(&json!({ "version": "abcdef012345", "without": "FILES_ID" }));
    let problem = cloudflare.update_at(&place).unwrap_err().to_string();
    assert!(problem.contains("only Dogear can give it"), "{problem}");
    let problem = Cloudflare::at(&api, "another").unwrap().update_at(&place).unwrap_err().to_string();
    assert!(problem.contains("doesn't take this key"), "{problem}");
    turn_off(&server(), &cloudflare, &made).unwrap();
    let problem = cloudflare.update_at(&place).unwrap_err().to_string();
    assert!(problem.contains("no such server"), "{problem}");
}
