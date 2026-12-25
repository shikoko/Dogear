//! Finds every mistake in a test plan at once, for whoever wrote it. A plan with mistakes is still shown as well as it can
//! be (plan.rs), so these are only for its writer.

use serde::Serialize;

use crate::plan::{self, Kind, Line, Step, line};
use crate::plan_commit::{self, branch_in};
use crate::plan_keys::{by_words, normal};
use crate::plan_parts::{What, part};
use crate::plan_step;
use crate::plan_there;
use crate::plan_ways;
use crate::run_line;
use crate::store::{Store, folder_name};

/// What's wrong in a plan, in plain words, and in which line, from 1.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Mistake {
    pub line: usize,
    pub words: String,
}

/// A step longer than this doesn't fit in the small box over the app.
const LONGEST: usize = 300;
/// How long to wait has to fit beside the step's number there.
const LONGEST_WAIT: usize = 30;
/// Each command has a key, from 1 to 9.
const MOST_COMMANDS: usize = 9;

const ASKS_AT_A_NOTE: &str =
    "This step checks a note, so its answer is whether that's fixed. Put the `Ask:` under a step of its own after it.";

impl Store {
    /// Every mistake in this plan, in the order of its lines. None if it's fine to save.
    pub fn check_plan(&self, project: &str, text: &str) -> Vec<Mistake> {
        let project = folder_name(project);
        let mut found = mistakes(text);
        found.extend(plan_there::elsewhere(text));
        let new = plan::read(text);
        let is_gone = |step: &&Step| !step.note.is_empty() && self.folder(&project, &step.note).is_err();
        let gone: Vec<_> = new.steps().filter(is_gone).collect();
        // One the plan had before was there then. Dogear deletes a note some time after it's fixed.
        let old = if gone.is_empty() { None } else { self.replaced_by(&project, &new) };
        let had = |id: &str| old.as_ref().is_some_and(|old| old.plan.steps().any(|step| step.note == id));
        for step in gone {
            if !had(&step.note) {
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
pub(crate) fn mistakes(text: &str) -> Vec<Mistake> {
    let mut found = Vec::new();
    let mut add = |line: usize, words: String| found.push(Mistake { line, words });
    let plan = plan::read(text);
    if plan.steps().next().is_none() {
        add(1, "There are no steps. Start each one with \"- \".".into());
    }
    let mut fence = None;
    let mut heading: Option<(usize, String)> = None;
    // There's a step in this section, for a line under it to be about.
    let mut step = false;
    // How many commands it has so far, and whether it asks something.
    let (mut commands, mut asked) = (0, false);
    let mut ids: Vec<String> = Vec::new();
    // All of the line before is a command, after this name.
    let mut before = "";
    for (at, raw) in text.lines().enumerate().map(|(at, raw)| (at + 1, raw)) {
        let after = std::mem::take(&mut before);
        if raw.trim().is_empty() {
            continue;
        }
        if raw.trim_start().starts_with("```") {
            fence = if fence.is_some() { None } else { Some(at) };
            continue;
        }
        if fence.is_some() {
            continue;
        }
        // All of what's on a line with "Run:" is the command, and an id can't be there.
        let what = match line(raw) {
            Line::Bullet(said) | Line::Words(said) => part(said).map(|it| it.0),
            _ => None,
        };
        let run = what == Some(What::Run);
        before = match what {
            Some(What::Run) => "Run:",
            Some(What::There) => "There:",
            _ => "",
        };
        let (rest, id) = if run { (raw.to_string(), String::new()) } else { plan_step::own_id(raw) };
        let id = normal(&id);
        if id.is_empty() {
            if !run && raw.split('`').step_by(2).any(|words| words.to_lowercase().contains("[id:")) {
                add(at, "Write a short name of your own after \"id:\", and close the bracket.".into());
            }
        } else if ids.contains(&id) {
            add(at, format!("Another step has the id \"{id}\" too. Give each its own."));
        } else if plan.steps().any(|step| step.id.is_empty() && by_words(step) == id) {
            add(at, format!("\"{id}\" is what another step says, so it can't be the id of this one."));
        }
        ids.push(id);
        let raw = rest.as_str();
        match line(raw) {
            Line::Heading(level, words) => {
                if let Some((line, name)) = heading.take() {
                    add(line, nothing_under(&name));
                }
                // The first one is the title.
                (heading, step) = ((level > 1).then(|| (at, words.to_string())), false);
            }
            Line::Bullet(said) | Line::Words(said) if part(said).is_some() => {
                heading = None;
                let under_a_step = step && (raw.starts_with([' ', '\t']) || matches!(line(raw), Line::Words(_)));
                in_part(said, under_a_step).into_iter().for_each(|words| add(at, words));
                if run {
                    continue;
                }
                if part(said).is_some_and(|it| it.0 == What::Ask) && under_a_step {
                    let about = plan.steps().find(|step| step.lines.contains(&(at - 1)));
                    if about.is_some_and(|step| step.kind != Kind::Step) {
                        add(at, "Only a step with something to do can have an `Ask:`.".into());
                    } else if about.is_some_and(|step| !step.note.is_empty()) {
                        add(at, ASKS_AT_A_NOTE.into());
                    } else if std::mem::replace(&mut asked, true) {
                        add(at, "This step asks two things, and it can have one `Ask:`. Split it.".into());
                    }
                }
                let before = commands;
                commands += commands_of(said);
                if before <= MOST_COMMANDS && commands > MOST_COMMANDS {
                    add(at, too_many(commands));
                }
            }
            Line::Bullet(words) | Line::Numbered(words) => {
                (heading, step) = (None, true);
                in_step(words).into_iter().for_each(|words| add(at, words));
                (commands, asked) = (commands_of(words), false);
                if commands > MOST_COMMANDS {
                    add(at, too_many(commands));
                }
            }
            Line::Words(words) => {
                heading = None;
                if !after.is_empty() {
                    add(
                        at,
                        format!("The whole command goes on the line with \"{after}\". This line isn't part of it."),
                    );
                }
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
        add(line, nothing_under(&name));
    }
    if let Some(line) = fence {
        add(line, "This block of code has no end. Close it with ```.".into());
    }
    found.extend(plan_ways::mistakes(&plan).into_iter().chain(plan_commit::mistakes(&plan)));
    found.sort_by_key(|mistake| mistake.line);
    found
}

/// How many keys its line takes. A place, a branch and a commit's message have one, too.
fn commands_of(words: &str) -> usize {
    match part(words) {
        Some((What::There | What::Commit | What::Message, _)) => 1,
        _ => words.matches('`').count() / 2,
    }
}

fn too_many(commands: usize) -> String {
    format!("This step has {commands} commands, and {MOST_COMMANDS} is the most. Split it.")
}

fn nothing_under(name: &str) -> String {
    format!("There's nothing under \"{name}\".")
}

/// In a line like "Menu: Tools > Rain".
fn in_part(words: &str, under_a_step: bool) -> Vec<String> {
    let Some((which, said)) = part(words) else { return in_words(words) };
    let mut found = if which == What::Run { run_line::mistakes(said) } else { in_words(words) };
    let name = words.split(':').next().unwrap_or_default().trim_matches('*');
    if !under_a_step {
        found.push(format!("Put \"{name}:\" under the step it's about, on a line that starts with two spaces."));
    }
    let length = said.chars().count();
    if which != What::Run && said.is_empty() {
        found.push(format!("There's nothing after \"{name}:\"."));
    } else if which == What::Wait && length > LONGEST_WAIT {
        found.push(format!("Write only how long after \"{name}:\", in {LONGEST_WAIT} letters or fewer."));
    } else if which == What::Ask && !said.ends_with('?') {
        found.push(format!(
            "Write a question that Yes or No answers after \"{name}:\", and end it with a question mark."
        ));
    } else if which == What::There && !plan_there::is_place(said) {
        found.push(format!(
            "Write only the command that takes them there after \"{name}:\", as the app gives it in `goThere` or as they'd \
             type it, like `go 120 40 8` or `go baker`."
        ));
    } else if which == What::Commit && branch_in(said).is_none() {
        found.push(format!(
            "Write only the branch's name after \"{name}:\", with \"new\" before it if they have to make the branch."
        ));
    }
    found
}

fn in_step(words: &str) -> Vec<String> {
    let mut found = in_words(words);
    if words.is_empty() {
        found.push("This step is empty.".into());
    }
    if ["stop", "stop:", "**stop:**"].contains(&words.to_lowercase().trim()) {
        found.push("Say after \"Stop:\" what you need to hear, and why.".into());
    }
    found
}

/// In any line of a step.
fn in_words(words: &str) -> Vec<String> {
    let mut found = Vec::new();
    let marks = words.matches('`').count();
    let length = words.chars().count();
    let lower = words.to_lowercase();
    if !marks.is_multiple_of(2) {
        found.push("A backtick is missing, so the command can't be copied.".into());
    }
    if length > LONGEST {
        found.push(format!(
            "This step is {length} letters long, and {LONGEST} is the most that fits over the app. Split it."
        ));
    }
    if lower.contains("[again]") || (lower.contains("[again:") && plan_step::said_aside(words, "again").1.is_empty()) {
        found.push(
            "Say after \"again:\" what changed, in other words than the last time, and close the bracket.".into(),
        );
    }
    if ["[note:", "(note:", "[notes:", "(notes:"].iter().any(|it| lower.contains(it))
        && plan_step::linked(words).1.is_empty()
    {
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
    fn the_parts_of_a_step_are_looked_at_too() {
        let folder = tempfile::tempdir().unwrap();
        let store = Store::new(folder.path().to_path_buf());
        let text = "## Walk\nSee: nothing yet\n- Fill the puddles\n  Menu: Tools > Rain\n  Wait:\n  - Wait: until the bar at the \
                    bottom is full\n  See: `go 1 is wrong\n  See: it rains [note: missing]\n- See: alone";
        let found: Vec<_> = store.check_plan("Town", text).into_iter().map(|it| (it.line, it.words)).collect();
        let lines: Vec<_> = found.iter().map(|(line, _)| *line).collect();
        assert_eq!(lines, [2, 5, 6, 7, 8, 9], "{found:#?}");
        assert_eq!(found[1].1, "There's nothing after \"Wait:\".");
    }

    #[test]
    fn two_steps_cant_share_an_id() {
        let folder = tempfile::tempdir().unwrap();
        let store = Store::new(folder.path().to_path_buf());
        let words = "a".repeat(290);
        let text = format!(
            "- The lamps come on [id: lamps]\n- {words} [id: {words}, as it was]\n- Look: `find [id: 1]`, `find [id: 1]`\n\
             - The bench\n- The lamps go out [id: Lamps]\n- The bag [id: the bench]\n- The dog [id: ]\n  See: It's [id: here"
        );
        let found: Vec<_> = store.check_plan("Town", &text).into_iter().map(|it| (it.line, it.words)).collect();
        let lines: Vec<_> = found.iter().map(|(line, _)| *line).collect();
        assert_eq!(lines, [5, 6, 7, 8], "{found:#?}");
    }

    #[test]
    fn a_command_to_run_is_looked_at_too() {
        let nine = ["`a`"; 9].join(", ");
        let text = format!(
            "Run: alone\n- Build: {nine}\n  Do: Get the code\n  Run: git pull\n  Run: `npm run build`\n\n  Run: npm run\n    build\n\
             \x20 Run:\n  See: it's ready\n- Run: npm run game\n- Look\n  Run: npm run a [id: a]"
        );
        let found: Vec<_> = mistakes(&text).into_iter().map(|it| (it.line, it.words)).collect();
        assert_eq!(found.iter().map(|(line, _)| *line).collect::<Vec<_>>(), [1, 8, 9, 11, 13], "{found:#?}");
        assert!(found[1].1.contains("This line isn't part of it"));
        assert!(found[3].1.starts_with("Put \"Run:\" under the step it's about"));
    }

    #[test]
    fn a_place_is_only_one_command() {
        let text = "- Look\n  Do: Go to the baker\n  There: `go baker` [note: a] [again: they moved]\n  There: the baker\n  There: `go a`, `go b`\n\
                    \x20 and wait\n  There:\nThere: go 1 2";
        let found: Vec<_> = mistakes(text).into_iter().map(|it| (it.line, it.words)).collect();
        assert_eq!(found.iter().map(|(line, _)| *line).collect::<Vec<_>>(), [4, 5, 6, 7], "{found:#?}");
        assert!(found[0].1.starts_with("Write only the command that takes them there after \"There:\""));
        assert!(found[2].1.starts_with("The whole command goes on the line with \"There:\""));
    }

    #[test]
    fn a_step_has_as_many_commands_as_there_are_keys() {
        let five = "`a`, `b`, `c`, `d`, `e`";
        let text =
            format!("- One: {five}\n  Do: {five}\n  Do: {five}\n- Two: {five}\n  Do: `a`\n- Ten: {five}, {five}");
        let found: Vec<_> = mistakes(&text).into_iter().map(|it| (it.line, it.words)).collect();
        assert_eq!(found.iter().map(|(line, _)| *line).collect::<Vec<_>>(), [2, 6], "{found:#?}");
        assert_eq!(found[0].1, "This step has 10 commands, and 9 is the most. Split it.");
    }

    #[test]
    fn a_good_plan_has_none() {
        let folder = tempfile::tempdir().unwrap();
        let store = Store::new(folder.path().to_path_buf());
        let id = store.create("Town", &Note::default(), Local::now()).unwrap().id;
        let text = format!(
            "# Rain\nBranch: a/b\n## Walk\nIn the town.\n- The bench: `sit` [note: {id}]\n  There: go 1 2\n- Stop: Tell me"
        );
        assert_eq!(store.check_plan("Town", &text), []);
        assert_eq!(store.check_plan("Town", "Hello").len(), 1);
    }
}
