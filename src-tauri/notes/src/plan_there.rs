//! Where to go for a step. An agent writes the command that takes you there after `There:`, and you only see a button for
//! it (src/ThereButton.tsx). Plans from before that have it among the commands to copy. There it's found, and gets the same
//! button.

use crate::plan::{Line, Step, line};
use crate::plan_check::Mistake;
use crate::plan_parts::{Part, What, part};
use crate::plan_step::{linked, said_aside};

/// What comes after "go" in a command of the Go language, for a terminal.
const OF_THE_LANGUAGE: [&str; 20] = [
    "bug",
    "build",
    "clean",
    "doc",
    "env",
    "fix",
    "fmt",
    "generate",
    "get",
    "help",
    "install",
    "list",
    "mod",
    "run",
    "telemetry",
    "test",
    "tool",
    "version",
    "vet",
    "work",
];

/// "go 120 40 8" and "go baker" take you somewhere.
fn goes(command: &str) -> bool {
    let to = command.strip_prefix("go ").and_then(|rest| rest.split_whitespace().next());
    to.is_some_and(|to| !OF_THE_LANGUAGE.contains(&to)) && !command.contains(char::is_control)
}

fn is_number(word: &str) -> bool {
    word.trim_end_matches([',', ';', '.']).parse::<f64>().is_ok()
}

/// The command after `There:`. None if that isn't all it says. An app can have another word for it than "go", and then it
/// stands between backticks or has numbers.
pub(crate) fn place_in(words: &str) -> Option<String> {
    let words = words.trim();
    let marked = words.strip_prefix('`').and_then(|rest| rest.strip_suffix('`'));
    let command = marked.unwrap_or(words).trim();
    let (what, to) = command.split_once(char::is_whitespace)?;
    let is_one = !command.contains('`') && !command.contains(char::is_control) && !is_number(what);
    let is_said = marked.is_some() || goes(command) || to.split_whitespace().all(is_number);
    (is_one && is_said).then(|| command.to_string())
}

/// The same with a note or a reason to test again on its line, which is about the step.
pub(crate) fn is_place(words: &str) -> bool {
    place_in(&said_aside(&linked(words).0, "again").0).is_some()
}

/// Takes the places out of a step's commands. Each becomes a part of its own, between the same ones as before.
pub(crate) fn find(step: &mut Step) {
    let has = |commands: &[String]| commands.iter().any(|it| goes(it));
    let own = has(&step.commands);
    if !own && !step.parts.iter().any(|part| part.what == What::Do && has(&part.commands)) {
        return;
    }
    if step.text.is_empty() {
        let first = step.parts.first().filter(|part| part.text.is_empty()).map(|part| part.commands.clone());
        step.bare = if step.commands.is_empty() { first.unwrap_or_default() } else { step.commands.clone() };
    }
    let commands = if own { std::mem::take(&mut step.commands) } else { Vec::new() };
    let parts = std::mem::take(&mut step.parts);
    let own = Part { commands, ..Part::default() };
    step.parts = [own].into_iter().chain(parts).flat_map(apart).filter(|part| !part.is_empty()).collect();
}

/// "Look around: `weather rain`, `go well`" is the words with the first command, and then a place.
fn apart(mut part: Part) -> Vec<Part> {
    if part.what != What::Do {
        return vec![part];
    }
    let commands = std::mem::take(&mut part.commands);
    let mut parts = vec![part];
    for command in commands {
        let what = if goes(&command) { What::There } else { What::Do };
        match parts.last_mut().filter(|last| what == What::Do && last.what == What::Do) {
            Some(last) => last.commands.push(command),
            None => parts.push(Part { what, commands: vec![command], ..Part::default() }),
        }
    }
    parts
}

/// The commands that go somewhere and aren't after `There:`. A plan from before that could have them, so a change that an
/// older server took is still made here (done.rs). That's why this isn't one of the other mistakes.
pub(crate) fn elsewhere(text: &str) -> Vec<Mistake> {
    let (mut found, mut fenced) = (Vec::new(), false);
    for (at, raw) in text.lines().enumerate() {
        if raw.trim_start().starts_with("```") {
            fenced = !fenced;
            continue;
        }
        let place = if fenced { Some(raw.trim().to_string()).filter(|it| goes(it)) } else { in_line(raw) };
        if let Some(place) = place {
            let words = format!(
                "The person never sees where a command goes, only a button. Take \"{place}\" out of here, and write it on a \
                 line of its own under the step or the `Do:` that it's for: `There: {place}`."
            );
            found.push(Mistake { line: at + 1, words });
        }
    }
    found
}

fn in_line(raw: &str) -> Option<String> {
    let (Line::Heading(_, words) | Line::Bullet(words) | Line::Numbered(words) | Line::Words(words)) = line(raw);
    // What's in these isn't for the app, but for the last.
    if let Some((What::Run | What::Commit | What::Files | What::Message | What::There, _)) = part(words) {
        return None;
    }
    let parts: Vec<_> = words.split('`').collect();
    // An odd one out isn't a command.
    let marked = parts.iter().skip(1).step_by(2).map(|it| it.trim()).filter(|_| !parts.len().is_multiple_of(2));
    let marked = marked.into_iter().find(|it| goes(it)).map(str::to_string);
    marked.or_else(|| parts.iter().step_by(2).find_map(|words| bare_place(words)))
}

/// "Type go 120 40 8 in the console" has one without backticks. "Go 3 steps back" doesn't.
fn bare_place(words: &str) -> Option<String> {
    let words: Vec<_> = words.split_whitespace().collect();
    let starts =
        |at: &usize| words[*at].eq_ignore_ascii_case("go") && words[at + 1..].iter().take(2).all(|it| is_number(it));
    let from = (0..words.len().saturating_sub(2)).find(starts)?;
    let to = words[from + 1..].iter().take_while(|it| is_number(it)).map(|it| it.trim_end_matches([',', ';', '.']));
    Some(format!("go {}", to.collect::<Vec<_>>().join(" ")))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::plan::{Plan, read};

    /// Every part of every step, as "there go well".
    fn parts(plan: &Plan) -> Vec<Vec<String>> {
        let words = |part: &Part| format!("{:?} {} {}", part.what, part.text, part.commands.join("/")).to_lowercase();
        plan.steps().map(|step| step.parts.iter().map(words).collect()).collect()
    }

    #[test]
    fn a_place_is_written_on_a_line_of_its_own() {
        let plan = read(
            "- Go to the baker from far away\n  Do: Go to the harbour\n  There: go harbour\n  Do: Fill the bucket: `bucket fill`\n  \
             There: `go baker` [id: baker] [note: 1 a]\n  and look\n- Look\n  There: `teleport 1 2`\n  There: the old well",
        );
        assert_eq!(
            parts(&plan),
            [
                vec![
                    "do go to the harbour ",
                    "there  go harbour",
                    "do fill the bucket bucket fill",
                    "there  go baker",
                    "do and look "
                ],
                vec!["there  teleport 1 2", "do the old well "],
            ]
        );
        let first = plan.steps().next().unwrap();
        assert_eq!((first.key.as_str(), first.note.as_str()), ("baker", "1 a"));
    }

    #[test]
    fn a_command_from_before_becomes_a_place_and_the_step_keeps_its_key() {
        let plan = read(
            "- The bench is gone: `go 1 2` [id: bench]\n- Walk to the well. It's full: `weather rain`, `go well`, `day`\n\
             - `go 1 2`, `day`\n- Look\n  Do: Go to the baker: `go baker`\n  Do: `go a`, `go b`\n- Stop: See `go well`, and tell me\n\
             - Build it: `go build ./...`\n  Run: go test\n- Copy all\n\n```\ngo 1 2\nday\n```",
        );
        let keys: Vec<_> = plan.steps().map(|step| step.key.as_str()).collect();
        assert_eq!(
            keys,
            [
                "bench",
                "walk to the well. it's full",
                "go 1 2 day",
                "look",
                "see `go well`, and tell me",
                "build it",
                "copy all"
            ]
        );
        let found = parts(&plan);
        assert_eq!(found[0], ["there  go 1 2"]);
        assert_eq!(found[1], ["do  weather rain", "there  go well", "do  day", "see it's full "]);
        assert_eq!(found[2], ["there  go 1 2", "do  day"]);
        assert_eq!(found[3], ["do go to the baker ", "there  go baker", "there  go a", "there  go b"]);
        assert_eq!(found[4], ["there  go well"]);
        assert_eq!(found[5], ["run  go test"]);
        let commands: Vec<_> = plan.steps().map(|step| step.commands.len()).collect();
        assert_eq!(commands, [0, 0, 0, 0, 0, 1, 1]);
    }

    #[test]
    fn only_a_command_is_a_place() {
        for words in ["go 120 40 8", "`go baker`", "go to the old well", "`home base`", "teleport -1.5 2"] {
            assert!(is_place(&format!("{words} [note: 1 a]")), "{words}");
        }
        for words in
            ["", "go", "`home`", "120 40 8", "baker", "the old well", "`go a`, `go b`", "at `go a`", "go test ./..."]
        {
            assert!(!is_place(words), "{words}");
        }
    }

    #[test]
    fn a_place_anywhere_else_is_found() {
        let text = "# Rain\nType go 1, 2 first.\n- The bench: `go 1 2`\n  There: go 1 2\n  Do: Go to the baker: `wave`, `go baker`\n  \
                    Run: go run .\n  Do: Build: `go build`\n  See: You go 3 steps, and they can go\n```\ngo well\n```\n- Go home\n  \
                    Commit: go/baker\n  Message: Make `go baker` work";
        let found = elsewhere(text);
        assert_eq!(found.iter().map(|it| it.line).collect::<Vec<_>>(), [2, 3, 5, 10], "{found:#?}");
        assert!(found[0].words.ends_with("`There: go 1 2`."), "{}", found[0].words);
        assert!(found.iter().all(|it| is_place(it.words.split("`There: ").nth(1).unwrap().trim_end_matches("`."))));
    }
}
