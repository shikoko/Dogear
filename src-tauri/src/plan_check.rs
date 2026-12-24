//! Finds every mistake in a test plan at once, for whoever wrote it. A plan with mistakes is still shown as well as it can
//! be (plan.rs), so these are only for its writer.

use serde::Serialize;

use crate::plan::{self, Line, line};
use crate::store::{Store, folder_name};

/// What's wrong in a plan, in plain words, and in which line, from 1.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Mistake {
    pub line: usize,
    pub words: String,
}

/// A step longer than this doesn't fit in the small box over the app.
const LONGEST: usize = 300;
/// Each command has a key, from 1 to 9.
const MOST_COMMANDS: usize = 9;

impl Store {
    /// Every mistake in this plan, in the order of its lines. None if it's fine to save.
    pub fn check_plan(&self, project: &str, text: &str) -> Vec<Mistake> {
        let project = folder_name(project);
        let mut found = mistakes(text);
        for step in plan::read(text).steps().filter(|step| !step.note.is_empty()) {
            if self.folder(&project, &step.note).is_err() {
                let at = text.lines().position(|line| line.contains(&step.note)).unwrap_or_default();
                let words = format!("There's no note called \"{}\" in {project}.", step.note);
                found.push(Mistake { line: at + 1, words });
            }
        }
        found.sort_by_key(|mistake| mistake.line);
        found
    }
}

/// The mistakes that can be seen without the project's notes.
fn mistakes(text: &str) -> Vec<Mistake> {
    let mut found = Vec::new();
    let mut add = |line: usize, words: String| found.push(Mistake { line, words });
    if plan::read(text).steps().next().is_none() {
        add(1, "There are no steps. Start each one with \"- \".".into());
    }
    let mut fence = None;
    let mut heading: Option<(usize, &str)> = None;
    for (at, raw) in text.lines().enumerate().map(|(at, raw)| (at + 1, raw)).filter(|(_, raw)| !raw.trim().is_empty()) {
        if raw.trim_start().starts_with("```") {
            fence = if fence.is_some() { None } else { Some(at) };
            continue;
        }
        if fence.is_some() {
            continue;
        }
        match line(raw) {
            Line::Heading(level, words) => {
                if let Some((line, name)) = heading.take() {
                    add(line, nothing_under(name));
                }
                // The first one is the title.
                heading = (level > 1).then_some((at, words));
            }
            Line::Bullet(words) | Line::Numbered(words) => {
                heading = None;
                in_step(words).into_iter().for_each(|words| add(at, words));
            }
            Line::Words(words) => {
                heading = None;
                for (name, what) in [("Branch:", "the git branch"), ("Version:", "the app's version")] {
                    let said = words.get(..name.len()).filter(|start| start.eq_ignore_ascii_case(name));
                    let value = said.map(|_| words[name.len()..].trim());
                    if value.is_some_and(|value| value.is_empty() || value.contains(char::is_whitespace)) {
                        add(at, format!("Write only {what} after \"{name}\", or leave the line out."));
                    }
                }
            }
        }
    }
    if let Some((line, name)) = heading {
        add(line, nothing_under(name));
    }
    if let Some(line) = fence {
        add(line, "This block of code has no end. Close it with ```.".into());
    }
    found
}

fn nothing_under(name: &str) -> String {
    format!("There's nothing under \"{name}\".")
}

fn in_step(words: &str) -> Vec<String> {
    let mut found = Vec::new();
    let marks = words.matches('`').count();
    let length = words.chars().count();
    let lower = words.to_lowercase();
    if words.is_empty() {
        found.push("This step is empty.".into());
    }
    if !marks.is_multiple_of(2) {
        found.push("A backtick is missing, so the command can't be copied.".into());
    }
    if marks / 2 > MOST_COMMANDS {
        found.push(format!("This step has {} commands, and {MOST_COMMANDS} is the most. Split it.", marks / 2));
    }
    if length > LONGEST {
        found.push(format!(
            "This step is {length} letters long, and {LONGEST} is the most that fits over the app. Split it."
        ));
    }
    if ["stop", "stop:", "**stop:**"].contains(&lower.trim()) {
        found.push("Say after \"Stop:\" what you need to hear, and why.".into());
    }
    if lower.contains("[again]") || (lower.contains("[again:") && plan::said_aside(words, "again").1.is_empty()) {
        found.push(
            "Say after \"again:\" what changed, in other words than the last time, and close the bracket.".into(),
        );
    }
    if ["[note:", "(note:"].iter().any(|it| lower.contains(it)) && plan::linked(words).1.is_empty() {
        found.push("Write the name of the note's folder after \"note:\", and close the bracket.".into());
    }
    found
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::note::Note;
    use chrono::Local;

    #[test]
    fn every_mistake_is_found_at_once_with_its_line() {
        let folder = tempfile::tempdir().unwrap();
        let store = Store::new(folder.path().to_path_buf());
        let long = "a".repeat(301);
        let text = format!(
            "# Rain\nBranch: the rain one\n\n## Empty\n\n## Walk\n- Stop:\n- Look: `go 1\n- [note: missing] The bench\n\
             - The lamp [note: here [again]\n- {long}\n\n```\ncode"
        );
        let found: Vec<_> = store.check_plan("Town", &text).into_iter().map(|it| (it.line, it.words)).collect();
        let lines: Vec<_> = found.iter().map(|(line, _)| *line).collect();
        assert_eq!(lines, [2, 4, 7, 8, 9, 10, 10, 11, 13], "{found:#?}");
        assert_eq!(found[1].1, "There's nothing under \"Empty\".");
        assert_eq!(found[4].1, "There's no note called \"missing\" in Town.");
    }

    #[test]
    fn a_good_plan_has_none() {
        let folder = tempfile::tempdir().unwrap();
        let store = Store::new(folder.path().to_path_buf());
        let id = store.create("Town", &Note::default(), Local::now()).unwrap().id;
        let text = format!(
            "# Rain\nBranch: a/b\n## Walk\nIn the town.\n- The bench: `go 1`, `go 2` [note: {id}]\n- Stop: Tell me"
        );
        assert_eq!(store.check_plan("Town", &text), []);
        assert_eq!(store.check_plan("Town", "Hello").len(), 1);
    }
}
