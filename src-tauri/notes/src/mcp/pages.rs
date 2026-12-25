//! What Claude reads: short lists, and one whole note at a time.

use std::collections::BTreeSet;
use std::fmt::Write;

use super::inputs::{ListNotes, Show};
use super::pictures;
use crate::labels::{parts_in, same as same_part};
use crate::note::{Note, Status, version_of};
use crate::page::what_happened;
use crate::settings::Settings;
use crate::store::Listed;

/// How many notes a list has, and how much of each.
pub const AT_ONCE: usize = 30;
const START: usize = 240;

/// An app can say a lot about itself. Claude Code takes about this much at once.
const LONGEST: usize = 40_000;

const ASK_FOR_A_VIDEO: &str = "The person made a video, so they want one of the fix (`after_video`): the two play side \
by side. Record the real app at the same spot and from the same side as `clip.mp4`, with the same thing happening, for \
about as long. If you can't, give an `after_picture`, and say why in `why_no_after`.";

const ASK_FOR_A_PICTURE: &str = "They also want to see it (`after_picture`): the real app, from the same place as \
`picture.png`. If you can't take one, say why in `why_no_after`.";

const ASK_FOR_THE_VERSION: &str = "This app has version numbers, so say in `version` which is the first one with the \
fix, if you know it. ";

/// The name that the other tools take.
fn name(listed: &Listed) -> String {
    format!("{}/{}", listed.project, listed.id)
}

/// A project as the other tools take it, with the name the person gave it.
pub fn project_name(folder: &str, settings: &Settings) -> String {
    let name = settings.name_of(folder);
    if name == folder { folder.into() } else { format!("{folder} (the person calls it {name})") }
}

pub fn list(notes: &[Listed], settings: &Settings, asked: &ListNotes) -> String {
    let (show, skip) = (asked.show, asked.skip);
    let project = asked.project.as_deref().map(str::trim).filter(|name| !name.is_empty());
    let folder = project.map(|name| settings.folder_of(name).unwrap_or_else(|| name.into()));
    let same = |listed: &&Listed| folder.as_ref().is_none_or(|name| listed.project.eq_ignore_ascii_case(name));
    let here: Vec<_> = notes.iter().filter(same).collect();
    if let (Some(name), true) = (project, here.is_empty()) {
        let mut all: Vec<_> = notes.iter().map(|listed| project_name(&listed.project, settings)).collect();
        all.sort_unstable();
        all.dedup();
        let all =
            if all.is_empty() { "no notes in Dogear yet".into() } else { format!("notes for {}", all.join(", ")) };
        return format!("There are no notes for a project called \"{name}\". There are {all}.");
    }
    let part = asked.part.as_deref().map(str::trim).filter(|part| !part.is_empty());
    let labelled = |note: &Note| {
        asked.kind.is_none_or(|kind| note.kind == kind.name()) && part.is_none_or(|part| same_part(&note.part, part))
    };
    // One that can't be read could be any.
    let is_wanted = |note: &Note| show.has(note.status) && labelled(note);
    let wanted: Vec<_> =
        here.iter().filter(|listed| !listed.unreadable.is_empty() || is_wanted(&listed.note)).collect();
    let shown: Vec<_> = wanted.iter().skip(skip).take(AT_ONCE).collect();
    let mut page = match (show, wanted.len()) {
        (Show::ToDo, 0) => "There are no notes to do.".to_string(),
        (_, 0) => "There are none.".into(),
        (_, count) if shown.len() < count => {
            format!("Notes {} to {} of {count}, newest first.", skip + 1, skip + shown.len())
        }
        (_, 1) => "1 note.".into(),
        (_, count) => format!("{count} notes, newest first."),
    };
    let named: BTreeSet<_> = shown.iter().map(|listed| &listed.project).collect();
    for folder in named.into_iter().filter(|folder| settings.name_of(folder) != folder.as_str()) {
        let _ = write!(page, "\nThe person calls the project `{folder}` \"{}\".", settings.name_of(folder));
    }
    for listed in &shown {
        let _ = write!(page, "\n\n- `{}`: {}\n  > {}", name(listed), state(listed), start(&listed.note.text));
        for added in &listed.note.added {
            let _ = write!(page, "\n  Added later: > {}", start(&added.text));
        }
        if let (Status::Claude, Some(again)) = (listed.note.status, listed.note.still_wrong.last()) {
            let _ = write!(page, "\n  Still wrong: > {}", start(&again.text));
        }
    }
    let older = wanted.len().saturating_sub(skip + AT_ONCE);
    if older > 0 {
        let _ = write!(page, "\n\n{older} more: ask again with `skip` {}.", skip + AT_ONCE);
    }
    page += &without_labels(notes, &shown);
    let count =
        |status| here.iter().filter(|listed| listed.unreadable.is_empty() && listed.note.status == status).count();
    let (check, fixed) = (count(Status::Check), count(Status::Fixed));
    if show == Show::ToDo && check + fixed > 0 {
        let _ = write!(page, "\n\nNot shown: {check} waiting for the person to check, {fixed} fixed.");
    }
    page
}

/// Asks for the labels of the notes that have none, with the parts to take them from.
fn without_labels(notes: &[Listed], shown: &[&&&Listed]) -> String {
    let without: Vec<_> = shown.iter().filter(|it| it.unreadable.is_empty() && !it.note.has_labels()).collect();
    if without.is_empty() {
        return String::new();
    }
    let mut words =
        "\n\nThe notes without labels need theirs: give them with `label_notes`, all in one call.".to_string();
    let projects: BTreeSet<_> = without.iter().map(|it| &it.project).collect();
    for project in projects {
        let its = notes.iter().filter(|it| &it.project == project);
        words += &format!(" {}", parts_in_words(project, &parts_in(its.map(|it| it.note.part.clone()))));
    }
    words
}

fn parts_in_words(project: &str, parts: &[String]) -> String {
    if parts.is_empty() {
        return format!("`{project}` has no parts yet, so choose the first ones.");
    }
    format!("The parts of `{project}`: {}.", parts.join(", "))
}

fn state(listed: &Listed) -> String {
    if !listed.unreadable.is_empty() {
        return format!("its file can't be read ({})", listed.unreadable);
    }
    let note = &listed.note;
    let mut words = vec![match note.status {
        Status::New => "new",
        Status::Claude if note.still_wrong.is_empty() => "with you",
        Status::Claude => "came back",
        Status::Check => "waiting for the person to check it",
        Status::Fixed => "fixed",
    }];
    words.extend(note.unread.then_some("changed since you read it"));
    words.extend(note.wants_video().then_some("has a video"));
    words.extend((!note.marks.is_empty()).then_some("the person drew on its picture"));
    let labels: Vec<_> = [&note.kind, &note.part].into_iter().filter(|label| !label.is_empty()).cloned().collect();
    let labels = if labels.is_empty() { "no labels yet".into() } else { format!("labels: {}", labels.join(" and ")) };
    words.push(&labels);
    words.join(", ")
}

/// In one line.
pub fn start(text: &str) -> String {
    let line = text.split_whitespace().collect::<Vec<_>>().join(" ");
    if line.chars().count() <= START {
        return line;
    }
    line.chars().take(START).chain(['…']).collect()
}

/// `files` is what to say instead of the folder, if the AI can't open it.
/// `parts` are the ones its project has.
pub fn note(listed: &Listed, parts: &[String], files: Option<String>) -> String {
    let note = &listed.note;
    if !listed.unreadable.is_empty() {
        let (name, folder) = (name(listed), listed.folder.display());
        return format!(
            "`{name}` can't be read ({}). It's `note.json` in `{folder}`. If you changed that file, put it right.",
            listed.unreadable
        );
    }
    let files = files.unwrap_or_else(|| format!("Folder: `{}`", listed.folder.display()));
    let mut page = format!("Note: `{}`\n{files}\n", name(listed));
    let pictures = pictures::names(note);
    if !pictures.is_empty() {
        let _ = writeln!(page, "Pictures for `see_pictures`: {}", pictures.join(", "));
    }
    if still_saving(note) {
        page += "Its video is still being saved. Read the note again in a few seconds.\n";
    }
    page += "\n";
    let about = what_happened(note);
    if about.chars().count() > LONGEST {
        page.extend(about.chars().take(LONGEST));
        page += "…\n\nThe rest is in `note.md`, in the note's folder.\n\n";
    } else {
        page += &about;
    }
    if !note.has_labels() {
        page += &format!(
            "## It has no labels yet\n\nGive it a kind and a part with `label_notes`. {}\n\n",
            parts_in_words(&listed.project, parts)
        );
    }
    page + &what_to_do(note)
}

fn still_saving(note: &Note) -> bool {
    note.wants_video() && note.clip.is_empty() && note.problem.is_empty() && note.status != Status::Fixed
}

fn what_to_do(note: &Note) -> String {
    match note.status {
        Status::Fixed => return "## It's fixed\n\nThe person closed this note. There's nothing left to do.\n".into(),
        Status::Check => {
            return format!(
                "## It's waiting for the person\n\nThis is what they were told was changed:\n\n> {}\n\nIf that isn't right \
                 any more, call `ready_to_check` again, with all of the answer.\n",
                start(&note.fix)
            );
        }
        Status::New | Status::Claude => {}
    }
    let show = if note.wants_video() { ASK_FOR_A_VIDEO } else { ASK_FOR_A_PICTURE };
    let version = if version_of(&note.place).is_empty() { "" } else { ASK_FOR_THE_VERSION };
    format!(
        "## When it's fixed\n\nCall `ready_to_check` with this note's name and what changed, instead of changing its \
         files. {version}{show} Never set a note to fixed: the person checks it and closes it.\n"
    )
}
