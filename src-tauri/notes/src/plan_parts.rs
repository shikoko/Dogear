//! The parts of a step, in the order they happen: what to do, the way through a menu, how long it takes, and what you
//! should see. An agent writes each on a line of its own under the step. If it didn't, some are still found in the step's
//! words.

use serde::Serialize;

use crate::plan_commit::branch_in;
use crate::plan_step::{capital, commands_in};
use crate::plan_there::place_in;
use crate::run_line;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum What {
    #[default]
    Do,
    /// A command that Dogear can run in a terminal, when you press its button.
    Run,
    /// Where to go. Its command is only behind a button (plan_there.rs).
    There,
    Menu,
    Wait,
    See,
    /// The branch to commit on, what goes in, and the commit's message (plan_commit.rs).
    Commit,
    Files,
    Message,
    /// What you answer once the step is done. It becomes the step's own (plan_ways.rs).
    Ask,
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize)]
pub struct Part {
    pub what: What,
    /// Empty for a menu, and for a command to run.
    pub text: String,
    /// The way through a menu, from the first one to what to choose.
    pub menu: Vec<String>,
    /// What to copy for this part, or the one command to run or to go there. For a commit, its branch or its message.
    pub commands: Vec<String>,
    /// The branch to commit on isn't there yet.
    #[serde(rename = "new")]
    pub is_new: bool,
}

impl Part {
    pub(crate) fn new(what: What, text: &str) -> Part {
        if what == What::Run {
            return Part { what, commands: run_line::command(text), ..Part::default() };
        }
        Part { what, text: text.to_string(), ..Part::default() }
    }

    /// Now that it has all its words, finds what's in them.
    pub(crate) fn understood(self) -> Part {
        match self.what {
            What::Menu => Part { menu: menus(&self.text), text: String::new(), ..self },
            What::Do | What::There => match place_in(&self.text).filter(|_| self.what == What::There) {
                Some(place) => Part { commands: vec![place], text: String::new(), ..self },
                // Anything else after "There:" is something to do.
                None => {
                    let (text, mut commands) = commands_in(&self.text);
                    commands.extend(self.commands);
                    Part { what: What::Do, text, commands, ..self }
                }
            },
            What::Commit => match branch_in(&self.text) {
                Some((branch, is_new)) => Part { text: String::new(), commands: vec![branch], is_new, ..self },
                None => self,
            },
            What::Message if !self.text.is_empty() => Part { commands: vec![self.text], text: String::new(), ..self },
            What::Run | What::Wait | What::See | What::Files | What::Message | What::Ask => self,
        }
    }

    pub(crate) fn is_empty(&self) -> bool {
        self.text.is_empty() && self.menu.is_empty() && self.commands.is_empty()
    }
}

const NAMES: [(&str, What); 10] = [
    ("do:", What::Do),
    ("run:", What::Run),
    ("there:", What::There),
    ("menu:", What::Menu),
    ("wait:", What::Wait),
    ("see:", What::See),
    ("commit:", What::Commit),
    ("files:", What::Files),
    ("message:", What::Message),
    ("ask:", What::Ask),
];

/// "Menu: Tools > Rain" is a menu, and gives what's after the colon.
pub(crate) fn part(words: &str) -> Option<(What, &str)> {
    let words = words.trim_start_matches('*');
    NAMES.iter().find_map(|(name, what)| {
        let said = words.get(..name.len()).filter(|start| start.eq_ignore_ascii_case(name))?;
        Some((*what, words[said.len()..].trim_start_matches('*').trim()))
    })
}

/// Each menu of "Tools > Lantern Town > Rain".
pub(crate) fn menus(path: &str) -> Vec<String> {
    let bare = |menu: &str| menu.trim().trim_matches(['`', '"', '“', '”', '*']).trim().to_string();
    path.replace("->", ">").split(['>', '→', '›']).map(bare).filter(|menu| !menu.is_empty()).collect()
}

/// What's in the words of a step that has more than one thing in them.
#[derive(Debug, Default, PartialEq, Eq)]
pub(crate) struct Found {
    /// The words that are left. Of the way through a menu, only the last one.
    pub title: String,
    pub parts: Vec<Part>,
}

const BETWEEN: [&str; 4] = [" > ", " → ", " › ", " -> "];

/// "Run Tools > Rain > Try It. After some minutes it rains" is a menu, a time to wait and something to see.
pub(crate) fn found_in(words: &str) -> Option<Found> {
    let between = BETWEEN.into_iter().find(|it| words.contains(it))?;
    let mut parts = words.split(between);
    let before = parts.next()?;
    let from = start_of_menu(before)?;
    let mut menu = vec![before[from..].to_string()];
    // Where the path ends in the words.
    let mut to = before.len();
    for part in parts {
        let end = end_of_menu(part);
        let name = part[..end].trim_end_matches(['.', '!', '?', ',', ':', ';', ' ']);
        if !is_name(name) {
            return None;
        }
        menu.push(name.to_string());
        to += between.len() + name.len();
        if end < part.len() {
            break;
        }
    }
    let last = menu.last().filter(|_| menu.len() > 1)?;
    let (before, after) = (&words[..from], &words[to..]);
    // "Go to the bakery: Tools > Bakery" says it already.
    let title = match before.strip_suffix([':', '(']).or_else(|| before.strip_suffix(": ")) {
        Some(before) => format!("{}{}", before.trim_end(), after.trim_start_matches(')')),
        None => format!("{before}{last}{after}"),
    };
    let rest = waited(&title).or_else(|| shown_in(&title)).unwrap_or(Found { title, parts: Vec::new() });
    let mut parts = vec![Part { what: What::Menu, menu, ..Part::default() }];
    parts.extend(rest.parts);
    Some(Found { title: rest.title.trim().trim_end_matches('.').to_string(), parts })
}

/// The same for a command that's only a way through a menu, as "`Window > Levels`" is.
pub(crate) fn is_path(command: &str) -> bool {
    let menu = menus(command);
    let plain = |name: &String| is_name(name) && !name.contains(['.', '/', '\\', '-', '$', '=']);
    BETWEEN.iter().any(|it| command.contains(it)) && menu.len() > 1 && menu.iter().all(plain)
}

/// What a sentence can start with before the first menu.
const DO: [&str; 24] = [
    "run", "open", "choose", "pick", "click", "select", "press", "go", "use", "start", "try", "do", "in", "from",
    "under", "then", "now", "check", "look", "set", "turn", "close", "wait", "tell",
];

fn does(word: &str) -> bool {
    DO.contains(&word.trim_end_matches([',', ':']).to_lowercase().as_str())
}

/// The first menu is the last words with a capital, without the "Run" before them.
fn start_of_menu(before: &str) -> Option<usize> {
    let mut from = None;
    for (at, word) in before.rmatch_indices(' ').map(|(at, _)| at + 1).chain([0]).map(|at| (at, &before[at..])) {
        let word = word.split(' ').next().unwrap_or_default();
        let goes_on = from.is_none() || !word.ends_with(['.', ',', ':', ';', '!', '?']);
        let bare = word.trim_start_matches('(');
        if !goes_on || !is_name(bare) || (from.is_some() && does(word)) {
            break;
        }
        from = Some(at + word.len() - bare.len());
        if bare.len() < word.len() {
            break;
        }
    }
    from
}

/// The last menu ends with the sentence, or where the sentence goes on without a capital: "and wait".
fn end_of_menu(part: &str) -> usize {
    let stops = [". ", "! ", "? ", ", ", "; ", ": ", " (", ")"];
    let joins = [" and ", " then ", " or ", " until ", " when ", " while ", " in the ", " on the ", " to "];
    let goes_on = |at: usize| part[at..].chars().next().is_some_and(char::is_lowercase);
    let stop = stops.iter().filter_map(|it| part.find(it));
    let join = joins.iter().filter_map(|it| part.find(it).filter(|at| goes_on(at + it.len())));
    stop.chain(join).min().unwrap_or(part.len())
}

fn is_name(words: &str) -> bool {
    let first = words.trim_start_matches(['"', '“', '\'']).chars().next();
    let number = first.is_some_and(|it| it.is_ascii_digit()) && words.contains(char::is_alphabetic);
    words.chars().count() <= 60 && (first.is_some_and(char::is_uppercase) || number)
}

const TIMES: [&str; 9] = ["second", "seconds", "minute", "minutes", "hour", "hours", "moment", "moments", "while"];

/// "Try It. After some minutes, it rains" as "Try It", "Some minutes" and "It rains".
fn waited(words: &str) -> Option<Found> {
    let sentences = words.match_indices(". ").map(|(at, mark)| at + mark.len());
    sentences.into_iter().find_map(|from| {
        let time = words[from..].strip_prefix("After ").or_else(|| words[from..].strip_prefix("In "))?;
        let plain = |word: &str| word.trim_end_matches([',', '.']).to_lowercase();
        let last = time.split(' ').take(5).find(|word| TIMES.contains(&plain(word).as_str()))?;
        let to = time.find(last)? + last.trim_end_matches([',', '.']).len();
        let then = time[to..].trim_start_matches([',', ' ']).trim_end_matches('.');
        // "After a minute, choose Use it" is something to do.
        if then.is_empty() || does(then.split(' ').next()?) {
            return None;
        }
        let parts = vec![Part::new(What::Wait, &capital(&time[..to])), Part::new(What::See, &capital(then))];
        Some(Found { title: words[..from].trim().to_string(), parts })
    })
}

/// What a sentence about something you see can start with. Any other may be one more thing to do.
const SEEN: [&str; 23] = [
    "a",
    "all",
    "an",
    "both",
    "each",
    "every",
    "everyone",
    "everything",
    "he",
    "her",
    "his",
    "it",
    "its",
    "no",
    "nobody",
    "nothing",
    "one",
    "she",
    "somebody",
    "the",
    "their",
    "there",
    "they",
];
/// These are in a sentence that asks something of you.
const ASKS: [&str; 10] = ["i", "if", "me", "my", "please", "send", "so", "tell", "you", "your"];

/// "Lower the bucket. It comes up full" is something to do, and what you should see then.
pub(crate) fn shown_in(words: &str) -> Option<Found> {
    let ends = [". ", "! ", "? "].iter().flat_map(|mark| words.match_indices(mark)).map(|(at, mark)| at + mark.len());
    let mut starts: Vec<usize> =
        ends.filter(|at| words[..*at].matches('`').count().is_multiple_of(2)).chain([0]).collect();
    starts.sort_unstable();
    let to = starts.iter().skip(1).copied().chain([words.len()]);
    let sentences: Vec<_> = starts.iter().zip(to).map(|(from, to)| words[*from..to].trim()).collect();
    let after = sentences.iter().rposition(|sentence| !is_seen(sentence))? + 1;
    let title = words[..*starts.get(after)?].trim().trim_end_matches('.').to_string();
    // "The lamps come on. They stay on" has nothing to do in it.
    let does_something = !starts_with(sentences[0], &SEEN) && !starts_with(sentences[0], &ASKS);
    let parts = sentences[after..].iter().map(|it| Part::new(What::See, it.trim_end_matches('.'))).collect();
    does_something.then_some(Found { title, parts })
}

fn is_seen(sentence: &str) -> bool {
    let asks = |word: &str| ASKS.contains(&word.trim_matches(|it: char| !it.is_alphanumeric()).to_lowercase().as_str());
    // "The menu opens, then choose Rain"
    let goes_on = |rest: &str| {
        let mut words = rest.split(' ').skip_while(|word| ["and", "then"].contains(word));
        words.next().is_some_and(does)
    };
    starts_with(sentence, &SEEN)
        && !sentence.ends_with('?')
        && !sentence.split(' ').any(asks)
        && !sentence.split(", ").skip(1).any(goes_on)
}

fn starts_with(sentence: &str, words: &[&str]) -> bool {
    sentence.split([' ', '\'', '’']).next().is_some_and(|first| words.contains(&first.to_lowercase().as_str()))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn said(parts: &[Part], what: What) -> String {
        let of = parts.iter().filter(|part| part.what == what);
        of.map(|part| if what == What::Menu { part.menu.join("/") } else { part.text.clone() })
            .collect::<Vec<_>>()
            .join("/")
    }

    fn found(words: &str) -> (String, String, String, String) {
        let Found { title, parts } = found_in(words).unwrap_or_else(|| panic!("{words}"));
        (title, said(&parts, What::Menu), said(&parts, What::Wait), said(&parts, What::See))
    }

    #[test]
    fn what_you_should_see_is_told_from_what_to_do() {
        let words = "Go to the well and lower the bucket. It comes up full. The water isn't dark";
        let Found { title, parts } = shown_in(words).unwrap();
        assert_eq!(title, "Go to the well and lower the bucket");
        assert_eq!(said(&parts, What::See), "It comes up full/The water isn't dark");
        let Found { title, parts } = shown_in("Pull. Then run `a. The b`. Nobody's there.").unwrap();
        assert_eq!((title.as_str(), said(&parts, What::See).as_str()), ("Pull. Then run `a. The b`", "Nobody's there"));
        for words in [
            "Lower the bucket",
            "Pull and build. If it fails, stop and copy the error",
            "The lamps come on. They stay on",
            "Look at the well. The first one can be slow, so look twice",
            "Open the menu. The list opens, then choose Rain",
            "Lower the bucket. It comes up full. Drink it",
            "Lower the bucket. Is it full? The water shines, tell me",
            "",
        ] {
            assert_eq!(shown_in(words), None, "{words}");
        }
    }

    #[test]
    fn a_step_written_in_one_breath_is_taken_apart() {
        let words = "Run Tools > Lantern Town > Rain in the Square > Try It. After some minutes a window says how it \
                     went, and the square is open";
        let (title, menu, wait, see) = found(words);
        assert_eq!((title.as_str(), wait.as_str()), ("Run Try It", "Some minutes"));
        assert_eq!(menu, "Tools/Lantern Town/Rain in the Square/Try It");
        assert_eq!(see, "A window says how it went, and the square is open");
    }

    #[test]
    fn only_the_menus_are_taken_out() {
        for (words, title, menu) in [
            ("Open Window > Levels.", "Open Levels", "Window/Levels"),
            (
                "In the editor, choose File → Save All and wait",
                "In the editor, choose Save All and wait",
                "File/Save All",
            ),
            (
                "Pull. Then Tools > Rain > Save and Close, twice",
                "Pull. Then Save and Close, twice",
                "Tools/Rain/Save and Close",
            ),
            ("Main Menu > Settings (or F1) opens", "Settings (or F1) opens", "Main Menu/Settings"),
            ("Tools > Rain. After a minute, choose Use It", "Rain. After a minute, choose Use It", "Tools/Rain"),
            ("Go to the bakery: Tools > Go To > Bakery.", "Go to the bakery", "Tools/Go To/Bakery"),
            ("Go to the bakery (Tools > Bakery), and in", "Go to the bakery, and in", "Tools/Bakery"),
            ("Tools > Rain. Is 5 > 4", "Rain. Is 5 > 4", "Tools/Rain"),
        ] {
            assert_eq!(found(words), (title.into(), menu.into(), String::new(), String::new()), "{words}");
        }
    }

    #[test]
    fn a_sum_or_a_command_is_no_menu() {
        for words in ["It's over 60 > 30 now", "FPS > 60", "the lamps > the moon", "Nothing here", "Open > ", "A > b"] {
            assert_eq!(found_in(words), None, "{words}");
        }
        assert!(is_path("Tools > Lantern Town > Rain") && is_path("Window > Levels"));
        for command in ["echo Hi > File", "Get-Date > Now", "npm run game", "Tools", "Dir > C:\\Out.txt"] {
            assert!(!is_path(command), "{command}");
        }
    }

    #[test]
    fn a_part_is_known_by_its_name() {
        assert_eq!(part("Menu: Tools > Rain"), Some((What::Menu, "Tools > Rain")));
        assert_eq!(part("**See:** it rains"), Some((What::See, "it rains")));
        assert_eq!(part("wait:"), Some((What::Wait, "")));
        assert_eq!(part("Do: Walk"), Some((What::Do, "Walk")));
        assert_eq!(part("**Run:** npm run build"), Some((What::Run, "npm run build")));
        assert_eq!(part("Done: Walk"), None);
        assert_eq!(part("Seen: nothing"), None);
        assert_eq!(menus("`Tools` > Rain>\"Try It\" -> "), ["Tools", "Rain", "Try It"]);
    }
}
