//! A note you marked fixed goes to the Recycle Bin by itself after a while. What it was about still counts: in the
//! statistics (fixed.rs), and as the answer of the test plan's step that checked it.

use std::fs::{self, OpenOptions};
use std::path::Path;

use chrono::{DateTime, Local, TimeDelta};

use crate::error::Result;
use crate::fixed::Fixed;
use crate::note::{Note, Status};
use crate::recycle::bin;
use crate::store::{Store, read, write};

/// The notebook says so too (`KEPT_DAYS` in src/lib/notes.ts).
const KEEP: TimeDelta = TimeDelta::days(30);

/// It was fixed at least this long ago. An older version of Dogear didn't say when, so then the time starts now.
pub(crate) fn fixed_since(folder: &Path, note: &mut Note, keep: TimeDelta, now: DateTime<Local>) -> Result<bool> {
    let Ok(fixed_at) = DateTime::parse_from_rfc3339(&note.fixed_at) else {
        note.fixed_at = now.to_rfc3339();
        write(folder, note)?;
        return Ok(false);
    };
    Ok(now.signed_duration_since(fixed_at) >= keep)
}

impl Store {
    /// Moves the notes that were fixed 30 days ago to the Recycle Bin. Only once the statistics have their numbers, as
    /// nothing else knows about a note that's gone.
    pub fn bin_old_notes(&self, now: DateTime<Local>) -> Result<()> {
        self.clear_old_notes(now, bin)
    }

    fn clear_old_notes(&self, now: DateTime<Local>, bin: impl Fn(&Path) -> Result<()>) -> Result<()> {
        let counted = self.fixed()?;
        for listed in self.list() {
            if listed.unreadable.is_empty() && listed.note.status == Status::Fixed {
                // If it can't be moved, it stays, and it's tried again later.
                let _ = self.clear_if_old(&listed.project, &listed.id, &counted, now, &bin);
            }
        }
        Ok(())
    }

    fn clear_if_old(
        &self,
        project: &str,
        id: &str,
        counted: &[Fixed],
        now: DateTime<Local>,
        bin: impl Fn(&Path) -> Result<()>,
    ) -> Result<()> {
        // Held to the end: you may be asking to check it again.
        let _turn = self.turn();
        let folder = self.folder(project, id)?;
        let mut note = read(&folder)?;
        if note.status != Status::Fixed || !fixed_since(&folder, &mut note, KEEP, now)? {
            return Ok(());
        }
        let is_it = |it: &Fixed| (it.project.as_str(), &it.at, &it.fixed_at) == (project, &note.at, &note.fixed_at);
        if !counted.iter().any(is_it) {
            return Ok(());
        }
        self.keep_answers(project, id)?;
        bin(&folder)
    }

    /// Writes down the answers that test plans have from this note, as you can answer a note anywhere. Without that, its
    /// step would be open again once the note is gone.
    pub(crate) fn keep_answers(&self, project: &str, id: &str) -> Result<()> {
        for plan in self.plans().into_iter().filter(|plan| plan.project == project) {
            let steps = plan.plan.steps().filter(|step| step.note == id);
            let from: Vec<_> =
                steps.filter_map(|step| Some((step.key.clone(), plan.answers.get(&step.key)?.clone()))).collect();
            if from.is_empty() {
                continue;
            }
            let kept = plan.file.with_extension("json");
            let used =
                [&kept, &plan.file].into_iter().find_map(|file| fs::metadata(file).and_then(|it| it.modified()).ok());
            self.change_answers(&plan, |answers| answers.steps.extend(from))?;
            // It isn't a plan you used just now: a new note would be taken for one about it.
            if let Some(used) = used {
                OpenOptions::new().write(true).open(&kept)?.set_modified(used)?;
            }
        }
        Ok(())
    }
}

#[cfg(test)]
#[path = "old_notes_tests.rs"]
mod tests;
