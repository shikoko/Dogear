//! What one step of a test plan says: its kind, its commands, its parts and the notes it checks.

use crate::plan::{Kind, Step, plain};
use crate::plan_parts::{found_in, is_path, menus};

/// Phrases that mean "wait for me", for a plan that doesn't mark its stops.
const WAITS: [&str; 6] =
    ["tell me it's done", "tell me when", "before you go on", "before going on", "wait for me", "wait for my"];

/// A step with its commands, its notes and its kind taken out of its words. A sentence at its end that asks you to stop
/// becomes a stop of its own, and a step that checks several notes becomes one for each.
pub(crate) fn understood(mut step: Step, asks: bool) -> Vec<Step> {
    // They can be at the end of any line.
    let (mut notes, mut again) = (Vec::new(), String::new());
    for words in [&mut step.text, &mut step.wait].into_iter().chain(&mut step.menu).chain(&mut step.see) {
        let (rest, linked) = linked(words);
        let (rest, why) = said_aside(&rest, "again");
        *words = plain(&rest);
        notes.extend(linked);
        again = if again.is_empty() { why } else { again };
    }
    let words = std::mem::take(&mut step.text);
    let marked = ["Stop:", "STOP:", "stop:", "Stop.", "STOP."].iter().find_map(|mark| words.strip_prefix(mark));
    let (words, kind, stop) = if asks {
        (words.as_str(), Kind::Ask, "")
    } else if let Some(rest) = marked.filter(|rest| !rest.trim().is_empty()) {
        (rest, Kind::Stop, "")
    } else if words.starts_with("Stop here") {
        (words.as_str(), Kind::Stop, "")
    } else if let Some(at) = last_sentence(&words).filter(|at| waits(&words[*at..])) {
        (&words[..at], Kind::Step, &words[at..])
    } else {
        (words.as_str(), Kind::Step, "")
    };
    let (text, mut commands) = commands_in(words);
    commands.append(&mut step.commands);
    let menu = step.menu.iter().flat_map(|path| menus(path)).collect();
    let mut first = Step { kind, text, commands, menu, again: again.clone(), ..step };
    first.see.retain(|words| !words.is_empty());
    if kind == Kind::Step && first.menu.is_empty() {
        find_menu(&mut first);
    }
    let (text, commands) = commands_in(stop);
    let stop = Step { kind: Kind::Stop, text, commands, again, ..Step::default() };
    let is_something = |step: &Step| !(step.text.is_empty() && step.commands.is_empty() && step.menu.is_empty());
    let first = Some(first).filter(is_something).map(|step| for_each_note(step, &notes)).unwrap_or_default();
    first.into_iter().chain(Some(stop).filter(is_something)).collect()
}

/// One step for each of its notes, so that each gets an answer of its own.
fn for_each_note(step: Step, notes: &[String]) -> Vec<Step> {
    let several = notes.len() > 1 && step.kind == Kind::Step;
    let notes = if several { notes } else { &notes[..notes.len().min(1)] };
    if notes.is_empty() {
        return vec![step];
    }
    let of = if several { notes.len() } else { 0 };
    let turn = |at: usize| if several { at + 1 } else { 0 };
    notes.iter().enumerate().map(|(at, note)| Step { note: note.clone(), turn: turn(at), of, ..step.clone() }).collect()
}

/// For a step that doesn't have it on a line of its own: a command that's a path, or a path in its words.
fn find_menu(step: &mut Step) {
    if let Some(at) = step.commands.iter().position(|command| is_path(command)) {
        let path = step.commands.remove(at);
        step.menu = menus(&path);
        let last = step.menu.last().cloned().unwrap_or_default();
        let marked = format!("`{path}`");
        if step.text.is_empty() || step.text.contains(&marked) {
            step.title = if step.text.is_empty() { last } else { step.text.replace(&marked, &last) };
        }
    } else if let Some(found) = found_in(&step.text) {
        (step.title, step.menu) = (found.title, found.menu);
        if step.wait.is_empty() && step.see.is_empty() {
            (step.wait, step.see) = (found.wait, found.see);
        }
    }
}

fn waits(sentence: &str) -> bool {
    let sentence = sentence.to_lowercase().replace('’', "'");
    // "If it fails, tell me before you go on" only stops you if it fails.
    !sentence.trim_start().starts_with("if ") && WAITS.iter().any(|it| sentence.contains(it))
}

/// Where the last sentence starts.
fn last_sentence(words: &str) -> Option<usize> {
    if words.is_empty() {
        return None;
    }
    let ends = |mark: &str| words.trim_end().rfind(mark).map(|at| at + mark.len());
    Some([". ", "! ", "? "].iter().filter_map(|mark| ends(mark)).max().unwrap_or(0))
}

/// "The bench [note: 2026-12-24 184210 the-bench]" is about that note. A path to it will do too, and so will several, with
/// commas between them.
pub(crate) fn linked(words: &str) -> (String, Vec<String>) {
    let (mut words, mut found) = (words.to_string(), Vec::new());
    for name in ["note", "notes"] {
        while let (rest, said) = said_aside(&words, name)
            && rest != words
        {
            found.extend(said.split(", ").map(id_of).filter(|id| !id.is_empty()));
            words = rest;
        }
    }
    (words, found)
}

/// A note's folder is its id.
fn id_of(path: &str) -> String {
    let path = path.replace('`', "").replace('\\', "/");
    let path = path.trim().trim_end_matches("/note.md").trim_end_matches("/note.json").trim_end_matches('/');
    path.rsplit('/').next().unwrap_or_default().trim().to_string()
}

/// Takes "[name: something]" out of the words. Empty if it isn't there.
pub(crate) fn said_aside(words: &str, name: &str) -> (String, String) {
    let lower = words.to_ascii_lowercase();
    for (open, close) in [(format!("[{name}:"), ']'), (format!("({name}:"), ')')] {
        if let Some(from) = lower.find(&open)
            && let Some(length) = words[from..].find(close)
        {
            let said = words[from + open.len()..from + length].trim().to_string();
            let rest = format!("{} {}", words[..from].trim_end(), words[from + length + 1..].trim_start());
            return (rest.trim().to_string(), said);
        }
    }
    (words.to_string(), String::new())
}

/// Takes the commands out of a step's words. One in the middle of a sentence is also left in it, or the sentence
/// wouldn't make sense.
pub(crate) fn commands_in(words: &str) -> (String, Vec<String>) {
    let parts: Vec<&str> = words.split('`').collect();
    // An odd one out isn't a command.
    if parts.len() < 3 || parts.len().is_multiple_of(2) {
        return (words.trim().to_string(), Vec::new());
    }
    let commands: Vec<String> =
        parts.iter().skip(1).step_by(2).map(|it| it.trim().to_string()).filter(|it| !it.is_empty()).collect();
    let (first, last) = (parts[0].trim(), parts[parts.len() - 1].trim());
    let joins = |part: &&str| ["", ",", "and", "or", "then", ", and", ", then", "/"].contains(&part.trim());
    let together = parts[2..parts.len() - 1].iter().step_by(2).all(joins);
    // "`weather rain`: The lamps come on"
    if first.is_empty()
        && together
        && let Some(rest) = last.strip_prefix([':', '-', '–', '—'])
    {
        return (capital(rest.trim()), commands);
    }
    // "The lamps come on: `weather rain`"
    if together && last.trim_matches(['.', ')']).is_empty() && (first.is_empty() || first.ends_with(END)) {
        return (first.trim_end_matches([':', '-', '–', '—', '(', ' ']).to_string(), commands);
    }
    (words.trim().to_string(), commands)
}

/// What a sentence can end in, before the commands that go with it.
const END: [char; 9] = [':', '.', '!', '?', '-', '–', '—', '(', ')'];

pub(crate) fn capital(words: &str) -> String {
    let mut letters = words.chars();
    letters.next().map(|first| first.to_uppercase().chain(letters).collect()).unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::plan::read;

    fn steps(text: &str) -> Vec<Step> {
        read(text).steps().cloned().collect()
    }

    #[test]
    fn a_step_with_its_parts_on_lines_of_their_own() {
        let steps = steps(
            "## Rain\n- Fill the puddles\n  Menu: Tools > Lantern Town > Fill the Puddles\n  Wait: a few minutes\n  \
             See: A window says how many\n    puddles it filled\n  - **See:** The stones are wet [again: wetter now]\n\
             - Look at the bench\n\nSee: this is about them all\n",
        );
        let [fill, look] = &steps[..] else { panic!("{steps:?}") };
        assert_eq!((fill.key.as_str(), fill.text.as_str()), ("fill the puddles", "Fill the puddles"));
        assert_eq!((fill.title.as_str(), fill.again.as_str()), ("", "wetter now"));
        assert_eq!(fill.menu, ["Tools", "Lantern Town", "Fill the Puddles"]);
        assert_eq!(fill.wait, "a few minutes");
        assert_eq!(fill.see, ["A window says how many puddles it filled", "The stones are wet"]);
        assert_eq!((look.see.len(), look.menu.len()), (0, 0));
    }

    #[test]
    fn a_menu_in_the_words_is_found_and_the_step_keeps_its_answer() {
        let words = "Run Tools > Lantern Town > Try It. After some minutes it rains";
        let steps = steps(&format!("- {words}\n- Open the levels: `Window > Levels`\n- `Tools > Rain`, `go 1 2`"));
        assert_eq!((steps[0].key.as_str(), steps[0].text.as_str()), (words.to_lowercase().as_str(), words));
        assert_eq!((steps[0].title.as_str(), steps[0].wait.as_str()), ("Run Try It", "Some minutes"));
        assert_eq!(steps[0].see, ["It rains"]);
        assert_eq!((steps[1].text.as_str(), steps[1].title.as_str()), ("Open the levels", ""));
        assert_eq!((steps[1].menu.join("/").as_str(), steps[1].commands.len()), ("Window/Levels", 0));
        assert_eq!((steps[2].title.as_str(), steps[2].commands.join("/").as_str()), ("Rain", "go 1 2"));
    }

    #[test]
    fn every_note_of_a_step_gets_an_answer() {
        let steps = steps(
            "- Walk to the bakery [note: 1 the-bench, C:\\Dogear\\Town\\2 the-lamp\\note.md]\n  Menu: Tools > Bakery\n\
             - The bag [note: 3 the-bag]\n- Stop: Tell me [note: 4 a, 5 b]\n",
        );
        let told: Vec<_> = steps.iter().map(|it| (it.key.as_str(), it.note.as_str(), it.turn, it.of)).collect();
        assert_eq!(
            told,
            [
                ("walk to the bakery [1 the-bench]", "1 the-bench", 1, 2),
                ("walk to the bakery [2 the-lamp]", "2 the-lamp", 2, 2),
                ("the bag", "3 the-bag", 0, 0),
                ("tell me", "4 a", 0, 0),
            ]
        );
        assert!(steps[..2].iter().all(|step| step.menu == ["Tools", "Bakery"]));
        assert_eq!(linked("A [note: a] b (Notes: c, d)"), ("A b".into(), vec!["a".into(), "c".into(), "d".into()]));
    }
}
