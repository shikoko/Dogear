//! One round of copying: first what an AI did there is done here, and then what's different here is sent there. So the
//! notes on this computer are always the ones that count, and nothing an AI did is written over before it's here.

use std::collections::{HashMap, HashSet};
use std::fs::{self, File};
use std::path::{Path, PathBuf};

use dogear_notes::done::Done;
use dogear_notes::error::Error;
use dogear_notes::mcp::pictures::small;
use dogear_notes::settings::Settings;
use dogear_notes::store::{Store, is_plain};
use reqwest::blocking::Body;
use serde::{Deserialize, Serialize};

use crate::server::{Change, Changed, LastAsked, News, Server};
use crate::what::{Item, Parcel, What, parcels};
use crate::{Problem, Result};

/// In Dogear's folder, for the files an AI sent. The dot keeps it from being taken for a project.
const CAME: &str = ".from-the-cloud";
/// The stamp of what an AI changed there (cloud/src/box.ts).
const THEIRS: &str = "cloud";
/// An AI can be busy there while Dogear sends. The rest is for the next round.
const TRIES: usize = 5;

/// How the cloud copy is doing.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Standing {
    pub used: u64,
    pub most: u64,
    /// Notes that don't fit.
    pub waiting: usize,
    /// Which AI was there last, and when.
    pub asked: Option<LastAsked>,
}

pub struct Copying {
    pub server: Server,
    /// The stamp of what's there, by path, and the revision that it's from.
    there: HashMap<String, String>,
    revision: Option<u64>,
    /// Files that came from there, and so needn't be sent.
    came: HashSet<String>,
    /// Files that are sent already, by path and stamp, while the words that go with them aren't.
    sent: HashMap<(String, String), String>,
}

/// What became of a note that was to be sent.
enum Outcome {
    /// It's there, and is this much more.
    Sent(u64),
    /// There's no room for it.
    Waits,
    /// An AI did something there since, so that has to be done here first.
    Behind,
}

enum Contents {
    File(PathBuf),
    Bytes(Vec<u8>),
}

impl Copying {
    pub fn new(server: Server) -> Self {
        Self { server, there: HashMap::new(), revision: None, came: HashSet::new(), sent: HashMap::new() }
    }

    /// `left` hears how many notes are still to be sent, whenever that changes. It gives false to stop there.
    pub fn round(
        &mut self,
        store: &Store,
        settings: &Settings,
        projects: &[String],
        left: &mut dyn FnMut(usize) -> bool,
    ) -> Result<Standing> {
        let mut standing = Standing::default();
        self.came.clear();
        for _ in 0..TRIES {
            let news = self.server.news()?;
            let after = self.catch_up(store, &news)?;
            if self.revision != Some(news.revision) {
                self.there = self.server.have()?;
                self.revision = Some(news.revision);
            }
            let News { used, most, asked, .. } = news;
            standing = Standing { used, most, waiting: 0, asked };
            if self.send(&mut standing, after, parcels(store, settings, projects), left)? {
                break;
            }
        }
        left(0);
        Ok(standing)
    }

    /// Does what an AI did there. Gives the number of the last thing.
    fn catch_up(&mut self, store: &Store, news: &News) -> Result<u64> {
        let folder = store.root().join(CAME);
        // Several notes can have the same one.
        let mut fetched = HashSet::new();
        let (mut after, mut is_all) = (0, true);
        for did in &news.done {
            let Some(done) = did.done() else {
                is_all = false;
                break;
            };
            if let Done::Ready { project, note, answer } = &done {
                let its = format!("{project}/{}/", note.id);
                self.came.retain(|path| !path.starts_with(&its));
                fs::create_dir_all(&folder)?;
                for name in [&answer.picture, &answer.video].into_iter().filter(|name| is_plain(name)) {
                    if !fetched.contains(name) && self.server.fetch(name, &folder.join(name))? {
                        fetched.insert(name.clone());
                    }
                }
            }
            if do_here(store, &done, &folder)?
                && let Done::Ready { project, note, .. } = &done
            {
                let fixed = store.one(project, &note.id)?.note;
                let names = [fixed.fix_picture, fixed.fix_video].into_iter().filter(|name| !name.is_empty());
                self.came.extend(names.map(|name| format!("{project}/{}/{name}", note.id)));
            }
            after = did.number;
        }
        if folder.exists() {
            let _ = fs::remove_dir_all(&folder);
        }
        if !is_all {
            // The server can be newer than this Dogear. What it did so far isn't done again, and the rest waits there.
            if after > 0 {
                self.change(after, Vec::new(), &[])?;
            }
            return Err(Problem::said(
                "Your AI did something in the cloud that only a newer Dogear knows. Nothing is lost. Update Dogear, and it \
                 goes on from there.",
            ));
        }
        Ok(after)
    }

    /// False if an AI did something there meanwhile.
    fn send(
        &mut self,
        standing: &mut Standing,
        after: u64,
        parcels: Vec<Parcel>,
        left: &mut dyn FnMut(usize) -> bool,
    ) -> Result<bool> {
        let here: HashSet<_> = parcels.iter().flat_map(|parcel| &parcel.items).map(|item| item.path.as_str()).collect();
        let gone: Vec<_> = self.there.keys().filter(|path| !here.contains(path.as_str())).cloned().collect();
        // Before anything is sent, as it makes room.
        if !gone.is_empty() || after > 0 {
            if !self.change(after, Vec::new(), &gone)? {
                return Ok(false);
            }
            standing.used = self.server.news()?.used;
        }
        let new: Vec<_> =
            parcels.into_iter().filter(|parcel| parcel.items.iter().any(|item| self.is_new(item))).collect();
        let mut notes = new.iter().filter(|parcel| parcel.is_note).count();
        for parcel in new {
            if !left(notes) {
                break;
            }
            notes -= usize::from(parcel.is_note);
            match self.send_parcel(after, parcel, standing.most.saturating_sub(standing.used))? {
                Outcome::Sent(size) => standing.used += size,
                Outcome::Waits => standing.waiting += 1,
                Outcome::Behind => return Ok(false),
            }
        }
        Ok(true)
    }

    fn is_new(&self, item: &Item) -> bool {
        self.there.get(&item.path) != Some(&item.stamp)
    }

    fn send_parcel(&mut self, after: u64, parcel: Parcel, free: u64) -> Result<Outcome> {
        let items: Vec<_> = parcel.items.into_iter().filter(|item| self.is_new(item)).collect();
        let (mut set, mut files) = (Vec::new(), Vec::new());
        // The smaller pictures aren't made for nothing.
        let known: u64 =
            items.iter().filter(|item| !self.is_there(&item.path, &item.stamp)).map(|item| item.size).sum();
        if known > free {
            return Ok(Outcome::Waits);
        }
        for Item { path, stamp, size, what } in items {
            let key = self.sent.get(&(path.clone(), stamp.clone())).cloned();
            let is_there = self.is_there(&path, &stamp);
            let mut change = Change { path, stamp, key, text: None };
            let contents = match what {
                What::Words(words) => {
                    change.text = Some(words);
                    None
                }
                _ if is_there => None,
                What::File(file) => Some((size, Contents::File(file))),
                What::Smaller(folder, name) => {
                    let Ok(jpeg) = small(&folder, &name) else {
                        // An AI can still download it as it is. This isn't tried again for the same picture.
                        self.there.insert(change.path, change.stamp);
                        continue;
                    };
                    Some((jpeg.len() as u64, Contents::Bytes(jpeg)))
                }
            };
            match contents {
                Some((size, contents)) => files.push((change, size, contents)),
                None => set.push(change),
            }
        }
        let sizes: Vec<_> = files.iter().map(|(_, size, _)| *size).collect();
        let size = sizes.iter().sum();
        if !sizes.is_empty() {
            let Some(rooms) = self.server.room(&sizes)? else { return Ok(Outcome::Waits) };
            for ((mut change, size, contents), room) in files.into_iter().zip(rooms) {
                let body = match contents {
                    Contents::Bytes(bytes) => Body::from(bytes),
                    Contents::File(file) => Body::sized(File::open(file)?, size),
                };
                self.server.send(&room, size, body)?;
                self.sent.insert((change.path.clone(), change.stamp.clone()), room.key.clone());
                change.key = Some(room.key);
                set.push(change);
            }
        }
        if set.is_empty() || self.change(after, set, &[])? { Ok(Outcome::Sent(size)) } else { Ok(Outcome::Behind) }
    }

    /// The file is in the cloud already, and only has to be put in its place.
    fn is_there(&self, path: &str, stamp: &str) -> bool {
        self.sent.contains_key(&(path.into(), stamp.into()))
            || (self.came.contains(path) && self.there.get(path).is_some_and(|stamp| stamp == THEIRS))
    }

    /// False if an AI did something there that isn't done here yet. Then nothing is changed.
    fn change(&mut self, after: u64, set: Vec<Change>, gone: &[String]) -> Result<bool> {
        let changed = self.server.change(after, &set, gone);
        if let Err(Problem::Said(_)) = changed {
            // If what was sent is too old, it has to be sent again.
            self.sent.clear();
        }
        let Changed::Done { revision } = changed? else { return Ok(false) };
        self.there.retain(|path, _| !gone.contains(path));
        for change in set {
            self.sent.retain(|(path, _), _| *path != change.path);
            self.there.insert(change.path, change.stamp);
        }
        self.revision = Some(revision);
        Ok(true)
    }
}

/// A note that can't be read, or a plan that isn't one, mustn't keep the rest from being done.
fn do_here(store: &Store, done: &Done, sent: &Path) -> Result<bool> {
    match store.catch_up(done, sent) {
        Err(problem @ Error::File(_)) => Err(problem.into()),
        other => Ok(other.unwrap_or(false)),
    }
}
