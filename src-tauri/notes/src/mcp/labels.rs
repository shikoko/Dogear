//! Labels the notes for the person, so that they can find and sort them. The kinds are always the same, and a new part
//! has to be asked for by name: otherwise every AI would have its own word for the same thing.

use std::collections::BTreeMap;

use super::Server;
use super::inputs::LabelNotes;
use super::ready::list;
use crate::done::{Done, Labels};
use crate::error::{Error, Result};
use crate::labels::{MOST, same, tidy};

impl Server {
    /// Each note by itself: a mistake in one doesn't hold up the others.
    pub(super) fn label(&self, asked: LabelNotes) -> Result<String> {
        let count = asked.notes.len();
        let new = asked.new_parts.iter().map(|part| tidy(part)).collect::<Result<Vec<_>>>()?;
        // What the notes of each project have, with what's added here.
        let mut parts: BTreeMap<String, Vec<String>> = BTreeMap::new();
        let mut done: BTreeMap<String, Vec<Labels>> = BTreeMap::new();
        let (mut yours, mut wrong) = (0, Vec::new());
        for asked in asked.notes {
            let labelled = self.find(&asked.note).and_then(|(project, id)| {
                let known = parts.entry(project.clone()).or_insert_with(|| self.store.parts(&project));
                let (kind, part) = (asked.kind.name(), known_part(known, &new, &asked.part)?);
                if self.store.label_for_you(&project, &id, kind, &part)? {
                    done.entry(project).or_default().push(Labels { id, kind: kind.into(), part });
                } else {
                    yours += 1;
                }
                Ok(())
            });
            if let Err(problem) = labelled {
                wrong.push((asked.note, problem));
            }
        }
        let labelled: usize = done.values().map(Vec::len).sum();
        for (project, notes) in done {
            self.did(|| Done::Labelled { project, notes });
        }
        if count == 0 {
            return Err(Error::said("There are no notes in `notes`."));
        }
        let mut words = match labelled {
            1 => "1 note is labelled.".to_string(),
            _ => format!("{labelled} notes are labelled."),
        };
        if yours > 0 {
            words += &format!(" The person chose the labels of {yours} themselves, so those stay as they are.");
        }
        match wrong.len() {
            0 => Ok(words),
            bad if bad == count => Err(Error::said(format!("Nothing is labelled.{}", list(&wrong)))),
            bad => Ok(format!("{words} {bad} aren't. Put them right, and send only them again.{}", list(&wrong))),
        }
    }
}

/// The project's word for it. A new one is only taken if it was asked for.
fn known_part(known: &mut Vec<String>, new: &[String], part: &str) -> Result<String> {
    let part = tidy(part)?;
    if let Some(its) = known.iter().find(|it| same(it, &part)) {
        return Ok(its.clone());
    }
    let has = if known.is_empty() { "none yet".into() } else { known.join(", ") };
    let Some(new) = new.iter().find(|it| !it.is_empty() && same(it, &part)) else {
        return Err(Error::said(format!(
            "\"{part}\" isn't one of the project's parts, which are: {has}. Take one of those. If none fits, add it with \
             `new_parts`."
        )));
    };
    if known.len() >= MOST {
        return Err(Error::said(format!("The project has {MOST} parts, and that's the most. Take one of: {has}.")));
    }
    known.push(new.clone());
    Ok(new.clone())
}
