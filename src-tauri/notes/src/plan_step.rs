//! What one step of a test plan says: its kind, its commands, its parts and the notes it checks.

use crate::plan::{Kind, Step, plain};
use crate::plan_parts::{Part, What, found_in, is_path, menus, shown_in};
use crate::plan_there;
use crate::plan_ways::only_if;

/// Phrases that mean "wait for me", for a plan that doesn't mark its stops.
const WAITS: [&str; 6] =
    ["tell me it's done", "tell me when", "before you go on", "before going on", "wait for me", "wait for my"];

/// A step with its commands, its notes and its kind taken out of its words. A sentence at its end that asks you to stop
/// becomes a stop of its own, and a step that checks several notes becomes one for each.
pub(crate) fn understood(mut step: Step, asks: bool) -> Vec<Step> {
    // They can be at the end of any line.
    let (mut notes, mut again, mut id) = (Vec::new(), String::new(), String::new());
    for words in [&mut step.text].into_iter().chain(step.parts.iter_mut().map(|part| &mut part.text)) {
        let (rest, own) = own_id(words);
        let (rest, linked) = linked(&rest);
        let (rest, why) = said_aside(&rest, "again");
        *words = plain(&rest);
        notes.extend(linked);
        again = if again.is_empty() { why } else { again };
        id = if id.is_empty() { plain(&own).split_whitespace().collect::<Vec<_>>().join(" ") } else { id };
    }
    let words = std::mem::take(&mut step.text);
    let (when, words) = only_if(&words).map_or((None, words.as_str()), |(yes, rest)| (Some(yes), rest));
    let marked = ["Stop:", "STOP:", "stop:", "Stop.", "STOP."].iter().find_map(|mark| words.strip_prefix(mark));
    let (words, kind, stop) = if asks {
        (words, Kind::Ask, "")
    } else if let Some(rest) = marked.filter(|rest| !rest.trim().is_empty()) {
        (rest, Kind::Stop, "")
    } else if words.starts_with("Stop here") {
        (words, Kind::Stop, "")
    } else if let Some(at) = last_sentence(words).filter(|at| waits(&words[*at..])) {
        (&words[..at], Kind::Step, &words[at..])
    } else {
        (words, Kind::Step, "")
    };
    let (text, mut commands) = commands_in(words);
    commands.append(&mut step.commands);
    // Fixed or Still wrong is the answer to a step that checks a note.
    let asks = question(&mut step.parts, kind == Kind::Step && notes.is_empty());
    let parts = step.parts.drain(..).map(Part::understood).filter(|part| !part.is_empty()).collect();
    let mut first = Step { kind, text, commands, parts, asks, when, again: again.clone(), id: id.clone(), ..step };
    if kind == Kind::Step {
        find_parts(&mut first);
    }
    let (text, commands) = commands_in(stop);
    let lines = first.lines.clone();
    let stop = Step { kind: Kind::Stop, text, commands, when, again, id, lines, ..Step::default() };
    let is_something = |step: &Step| !(step.text.is_empty() && step.commands.is_empty() && step.parts.is_empty());
    let [first, stop] = [first, stop].map(|step| Some(step).filter(is_something).map(with_places));
    let first = first.map(|step| for_each_note(step, &notes)).unwrap_or_default();
    first.into_iter().chain(stop).collect()
}

fn with_places(mut step: Step) -> Step {
    plan_there::find(&mut step);
    step
}

/// Takes out the question that Yes or No answers, if there can be one. Anything else after "Ask:" is something to do.
fn question(parts: &mut Vec<Part>, can_ask: bool) -> String {
    let asks = parts.iter().rposition(|part| can_ask && part.what == What::Ask && part.text.ends_with('?'));
    let asks = asks.map(|at| parts.remove(at).text).unwrap_or_default();
    parts.iter_mut().filter(|part| part.what == What::Ask).for_each(|part| part.what = What::Do);
    asks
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

/// What a step doesn't have on lines of its own: a command that's the way through a menu, one in its words, or what you
/// should see. If the agent wrote any part, it said what there is.
fn find_parts(step: &mut Step) {
    if step.parts.iter().any(|part| part.what != What::Wait && part.what != What::See) {
        return;
    }
    let written = !step.parts.is_empty();
    if let Some(at) = step.commands.iter().position(|command| is_path(command)) {
        let path = step.commands.remove(at);
        let menu = menus(&path);
        let last = menu.last().cloned().unwrap_or_default();
        let marked = format!("`{path}`");
        if step.text.is_empty() || step.text.contains(&marked) {
            step.title = if step.text.is_empty() { last } else { step.text.replace(&marked, &last) };
        }
        step.parts.insert(0, Part { what: What::Menu, menu, ..Part::default() });
    } else if let Some(mut found) = found_in(&step.text) {
        step.title = found.title;
        found.parts.truncate(if written { 1 } else { found.parts.len() });
        step.parts.splice(..0, found.parts);
    } else if let Some(found) = shown_in(&step.text).filter(|_| !written) {
        (step.title, step.parts) = (found.title, found.parts);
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

/// Takes "[id: something]" out of the words. A command can have the same in it, and that one stays. The id can be the
/// step's old words, with brackets of their own: "[id: press [e] to talk]". What the line starts with stays.
pub(crate) fn own_id(words: &str) -> (String, String) {
    const OPEN: &str = "[id:";
    let lower = words.to_ascii_lowercase();
    let in_words = |from: &usize| words[..*from].matches('`').count().is_multiple_of(2);
    let found = lower.match_indices(OPEN).map(|(from, _)| from).find(in_words);
    let Some((from, length)) = found.and_then(|from| closes(&words[from..]).map(|length| (from, length))) else {
        return (words.to_string(), String::new());
    };
    let rest = format!("{} {}", words[..from].trim_end(), words[from + length + 1..].trim_start());
    (rest.trim_end().to_string(), words[from + OPEN.len()..from + length].trim().to_string())
}

/// Where the bracket that these words start with closes. If the ones in it don't add up, at the first that does.
fn closes(words: &str) -> Option<usize> {
    let mut open = 0;
    let whole = words.char_indices().find(|(_, letter)| {
        open += i32::from(*letter == '[') - i32::from(*letter == ']');
        open == 0
    });
    whole.map(|(at, _)| at).or_else(|| words.find(']'))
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

    /// Every part in one line, as "do go home [go home]".
    fn parts(step: &Step) -> Vec<String> {
        let words = |part: &Part| {
            let said = format!("{:?} {}{}", part.what, part.text, part.menu.join("/")).to_lowercase();
            if part.commands.is_empty() { said } else { format!("{said} {:?}", part.commands) }
        };
        step.parts.iter().map(words).collect()
    }

    #[test]
    fn what_there_is_to_do_keeps_its_order_and_its_commands() {
        let steps = steps(
            "- Draw water from the well\n  Do: Light the moon: `moon new`\n  See: The cat\n  Do: Lower the bucket\n    slowly\n  \
             Do: `moon full`\n  Do: Run this\n  ```\n  one\n  ```\n  See: It shines [again: brighter]\n- `day 1`\n  Do: Look",
        );
        assert_eq!(
            parts(&steps[0]),
            [
                "do light the moon [\"moon new\"]",
                "see the cat",
                "do lower the bucket slowly",
                "do  [\"moon full\"]",
                "do run this [\"one\"]",
                "see it shines"
            ]
        );
        assert_eq!((steps[0].key.as_str(), steps[0].again.as_str()), ("draw water from the well", "brighter"));
        assert_eq!((steps[0].commands.len(), steps[1].key.as_str()), (0, "day 1"));
    }

    #[test]
    fn a_command_to_run_is_only_what_its_line_says() {
        let steps = steps(
            "- Pull and build. It ends well\n  Do: Get the newest code: `get 1`\n  Run: git pull && echo __a__ [note: x]\n  goes on\n  \
             Run: `npm run build`\n  ```\n  two\n  ```\n  Run:\n- See the\n  Run: a > b\n\nRun: c",
        );
        assert_eq!(
            parts(&steps[0]),
            [
                "do get the newest code [\"get 1\"]",
                "run  [\"git pull && echo __a__ [note: x]\"]",
                "do goes on",
                "run  [\"npm run build\"]",
            ]
        );
        assert_eq!((steps[0].note.as_str(), steps[0].commands.join("/").as_str()), ("", "two"));
        assert_eq!((steps[0].title.as_str(), parts(&steps[1])), ("", vec!["run  [\"a > b\"]".to_string()]));
    }

    #[test]
    fn what_you_should_see_is_found_and_the_step_keeps_its_answer() {
        let words = "Go to the well and lower the bucket. It comes up full";
        let steps =
            steps(&format!("- {words}: `moon new`, `moon full`\n- {words}\n  See: It shines\n- Stop: Wait. The end"));
        assert_eq!((steps[0].key.as_str(), steps[0].text.as_str()), (words.to_lowercase().as_str(), words));
        assert_eq!(steps[0].title, "Go to the well and lower the bucket");
        assert_eq!((parts(&steps[0]), steps[0].commands.len()), (vec!["see it comes up full".to_string()], 2));
        assert_eq!((steps[1].title.as_str(), parts(&steps[1])), ("", vec!["see it shines".to_string()]));
        assert_eq!((steps[2].title.as_str(), steps[2].parts.len()), ("", 0));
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
        let menu = "menu tools/lantern town/fill the puddles";
        let see = ["see a window says how many puddles it filled", "see the stones are wet"];
        assert_eq!(parts(fill), [menu, "wait a few minutes", see[0], see[1]]);
        assert_eq!(look.parts, []);
    }

    #[test]
    fn a_menu_in_the_words_is_found_and_the_step_keeps_its_answer() {
        let words = "Run Tools > Lantern Town > Try It. After some minutes it rains";
        let steps = steps(&format!("- {words}\n- Open the levels: `Window > Levels`\n- `Tools > Rain`, `day 1 2`"));
        assert_eq!((steps[0].key.as_str(), steps[0].text.as_str()), (words.to_lowercase().as_str(), words));
        assert_eq!(steps[0].title, "Run Try It");
        assert_eq!(parts(&steps[0]), ["menu tools/lantern town/try it", "wait some minutes", "see it rains"]);
        assert_eq!((steps[1].text.as_str(), steps[1].title.as_str()), ("Open the levels", ""));
        assert_eq!((parts(&steps[1]), steps[1].commands.len()), (vec!["menu window/levels".to_string()], 0));
        assert_eq!((steps[2].title.as_str(), steps[2].commands.join("/").as_str()), ("Rain", "day 1 2"));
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
        assert!(steps[..2].iter().all(|step| parts(step) == ["menu tools/bakery"]));
        assert_eq!(linked("A [note: a] b (Notes: c, d)"), ("A b".into(), vec!["a".into(), "c".into(), "d".into()]));
    }
}
