//! A server that's newer than this Dogear, as GitHub can put one there (update.rs). What it knows and this Dogear
//! doesn't has to wait there.

#![allow(clippy::unwrap_used, reason = "a test may stop where it fails")]

use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpListener;
use std::sync::mpsc::{Receiver, channel};
use std::thread;

use chrono::Local;
use dogear_copy::round::Copying;
use dogear_copy::server::Server;
use dogear_notes::done::{Done, Labels, Seen};
use dogear_notes::note::{Note, Status};
use dogear_notes::settings::Settings;
use dogear_notes::store::Store;
use serde_json::{Value, json};

/// Always says that an AI did these. Gives its address, and what it was asked to change.
fn newer(done: Value) -> (String, Receiver<Value>) {
    let (listener, (say, heard)) = (TcpListener::bind("127.0.0.1:0").unwrap(), channel());
    let address = format!("http://{}", listener.local_addr().unwrap());
    thread::spawn(move || {
        for stream in listener.incoming() {
            let mut stream = BufReader::new(stream.unwrap());
            let (mut first, mut length) = (String::new(), 0);
            stream.read_line(&mut first).unwrap();
            loop {
                let mut line = String::new();
                stream.read_line(&mut line).unwrap();
                if line.trim().is_empty() {
                    break;
                }
                if let Some(it) = line.to_lowercase().strip_prefix("content-length:") {
                    length = it.trim().parse().unwrap();
                }
            }
            let mut body = vec![0; length];
            stream.read_exact(&mut body).unwrap();
            let answer = if first.contains("/dogear/news") {
                json!({ "revision": 1, "done": done, "used": 0, "most": 9, "asked": null, "version": "9-new", "more": 1 })
            } else {
                say.send(json!({ "asked": first, "with": serde_json::from_slice::<Value>(&body).unwrap() })).unwrap();
                json!({ "behind": true })
            }
            .to_string();
            let head = "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nConnection: close\r\nContent-Length:";
            write!(stream.get_mut(), "{head} {}\r\n\r\n{answer}", answer.len()).unwrap();
        }
    });
    (address, heard)
}

#[test]
fn what_only_a_newer_dogear_knows_waits_there() {
    let folder = tempfile::tempdir().unwrap();
    let store = Store::new(folder.path().into());
    let note = Note { text: "The door is stuck".into(), ..Note::default() };
    let listed = store.create("Town", &note, Local::now()).unwrap();
    let project = || "Town".to_string();
    let read = Done::Read { project: project(), note: Seen::of(&listed.id, &listed.note) };
    let labels = Labels { id: listed.id.clone(), kind: "look".into(), part: "Doors".into() };
    let labelled = Done::Labelled { project: project(), notes: vec![labels] };

    // Something new, and something that has more to it now, deep inside.
    let mut more = serde_json::to_value(&labelled).unwrap();
    more["notes"][0]["colour"] = "red".into();
    for new in [json!({ "did": "painted", "project": "Town" }), more] {
        let done = json!([{ "number": 4, "did": read }, { "number": 5, "did": new }, { "number": 6, "did": labelled }]);
        let (address, heard) = newer(done);
        let mut copying = Copying::new(Server::new(&address, "secret").unwrap());
        let round = copying.round(&store, &Settings::default(), &[project()], &mut |_| true);
        assert!(round.unwrap_err().to_string().contains("Update Dogear"));
        let asked: Vec<_> = heard.try_iter().collect();
        assert_eq!(asked.len(), 1, "{asked:?}");
        assert_eq!(asked[0]["with"], json!({ "after": 4, "set": [], "gone": [] }));
        let now = store.one("Town", &listed.id).unwrap().note;
        assert_eq!((now.status, now.part.as_str()), (Status::Claude, ""));
    }
}
