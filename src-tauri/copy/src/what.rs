//! What goes to the cloud copy: the open notes and the test plans of the projects that are turned on. Each note is sent
//! as a whole, its files before its words, so that an AI never reads about a picture that isn't there.

use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

use dogear_notes::done::stand_in;
use dogear_notes::fix_files::inside;
use dogear_notes::mcp::cloud::small_name;
use dogear_notes::mcp::pictures;
use dogear_notes::note::{Note, Status};
use dogear_notes::settings::Settings;
use dogear_notes::store::{Listed, Store};
use serde_json::json;

/// A picture as small as this is shown to an AI as it is. The moments from a video are.
const SMALL: u64 = 1_000_000;

pub enum What {
    Words(String),
    File(PathBuf),
    /// The picture with this name in the folder, made smaller.
    Smaller(PathBuf, String),
}

/// One file in the cloud copy.
pub struct Item {
    /// The project, the note and the name, with a slash between them.
    pub path: String,
    /// Another one when it has changed.
    pub stamp: String,
    pub size: u64,
    pub what: What,
}

/// What's sent together.
pub struct Parcel {
    pub is_note: bool,
    pub items: Vec<Item>,
}

/// How much there is of a project.
#[derive(Clone, Debug, Default, PartialEq, Eq, serde::Serialize)]
pub struct Amount {
    pub notes: usize,
    pub size: u64,
}

impl Item {
    fn words(path: String, words: String) -> Self {
        Self { path, stamp: stand_in([words.as_str()]), size: 0, what: What::Words(words) }
    }
}

fn is_open(listed: &Listed) -> bool {
    listed.unreadable.is_empty() && listed.note.status != Status::Fixed
}

/// Everything, the newest notes first.
pub fn parcels(store: &Store, settings: &Settings, projects: &[String]) -> Vec<Parcel> {
    if projects.is_empty() {
        return Vec::new();
    }
    let mut words = vec![Item::words("settings.json".into(), names(settings, projects))];
    for plan in store.plans().into_iter().filter(|plan| projects.contains(&plan.project)) {
        let path = format!("{}/plans/{}", plan.project, plan.name);
        if let Ok(text) = fs::read_to_string(&plan.file) {
            words.push(Item::words(format!("{path}.md"), text));
            words.extend(store.answers_as_given(&plan).map(|answers| Item::words(format!("{path}.json"), answers)));
            let runs = store.runs_for_the_cloud(&plan.project, &plan.name);
            words.extend(runs.map(|runs| Item::words(format!("{path}.printed/runs.json"), runs)));
        }
    }
    let notes = store.list().into_iter().filter(|it| projects.contains(&it.project) && is_open(it));
    let notes = notes.filter_map(|listed| Some(Parcel { is_note: true, items: note(&listed)? }));
    [Parcel { is_note: false, items: words }].into_iter().chain(notes).collect()
}

/// How much each project would take, whether it's turned on or not.
pub fn amounts(store: &Store) -> BTreeMap<String, Amount> {
    let mut all: BTreeMap<String, Amount> = BTreeMap::new();
    for listed in store.list().iter().filter(|it| is_open(it)) {
        let amount = all.entry(listed.project.clone()).or_default();
        amount.notes += 1;
        amount.size += files(&listed.note)
            .iter()
            .filter_map(|name| about(&inside(&listed.folder, name)?))
            .map(|it| it.0)
            .sum::<u64>();
    }
    all
}

/// Only what an AI needs of your settings: what you call the projects that are turned on, and that they're there.
fn names(settings: &Settings, projects: &[String]) -> String {
    let apps: Vec<_> = projects.iter().map(|project| json!({ "exe": "", "project": project })).collect();
    let names: BTreeMap<_, _> = settings.names.iter().filter(|(project, _)| projects.contains(project)).collect();
    json!({ "apps": apps, "names": names }).to_string()
}

/// The names of the files a note has.
fn files(note: &Note) -> Vec<&str> {
    let tries = note.still_wrong.iter().flat_map(|again| [&again.fix_video, &again.picture, &again.clip]);
    let mut all = pictures::names(note);
    all.extend([&note.clip, &note.fix_video, &note.log].into_iter().chain(tries).map(String::as_str));
    all.retain(|name| !name.is_empty());
    all.sort_unstable();
    all.dedup();
    all
}

/// Its size, and when it was changed.
fn about(file: &Path) -> Option<(u64, String)> {
    let about = fs::metadata(file).ok().filter(|about| about.is_file() && about.len() > 0)?;
    let at = about.modified().ok()?.duration_since(UNIX_EPOCH).ok()?.as_millis();
    Some((about.len(), format!("{}-{at}", about.len())))
}

/// None if it was deleted meanwhile.
fn note(listed: &Listed) -> Option<Vec<Item>> {
    let folder = format!("{}/{}", listed.project, listed.id);
    let words = fs::read_to_string(listed.folder.join("note.json")).ok()?;
    let shown = pictures::names(&listed.note);
    let mut items = Vec::new();
    for name in files(&listed.note) {
        // The note's file says the names, and anything can write that.
        let Some((file, (size, stamp))) = inside(&listed.folder, name)
            .and_then(|file| Some((about(&file)?, file)))
            .map(|(about, file)| (file, about))
        else {
            continue;
        };
        let path = format!("{folder}/{name}");
        if shown.contains(&name) && !(size <= SMALL && name.ends_with(".jpg")) {
            let what = What::Smaller(listed.folder.clone(), name.into());
            items.push(Item { path: small_name(&path), stamp: stamp.clone(), size: 0, what });
        }
        items.push(Item { path, stamp, size, what: What::File(file) });
    }
    items.push(Item::words(format!("{folder}/note.json"), words.trim_start_matches('\u{feff}').into()));
    Some(items)
}
