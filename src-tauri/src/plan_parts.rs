//! The parts of a step: the way through a menu, how long it takes, and what you should see. An agent writes each on a line
//! of its own under the step. If it didn't, the way through a menu is still found in the step's words.

use crate::plan_step::capital;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Part {
    Menu,
    Wait,
    See,
}

const NAMES: [(&str, Part); 3] = [("menu:", Part::Menu), ("wait:", Part::Wait), ("see:", Part::See)];

/// "Menu: Tools > Rain" is a menu, and gives what's after the colon.
pub(crate) fn part(words: &str) -> Option<(Part, &str)> {
    let words = words.trim_start_matches('*');
    NAMES.iter().find_map(|(name, part)| {
        let said = words.get(..name.len()).filter(|start| start.eq_ignore_ascii_case(name))?;
        Some((*part, words[said.len()..].trim_start_matches('*').trim()))
    })
}

/// Each menu of "Tools > Lantern Town > Rain".
pub(crate) fn menus(path: &str) -> Vec<String> {
    let bare = |menu: &str| menu.trim().trim_matches(['`', '"', '“', '”', '*']).trim().to_string();
    path.replace("->", ">").split(['>', '→', '›']).map(bare).filter(|menu| !menu.is_empty()).collect()
}

/// What's in the words of a step that has the way through a menu in them.
#[derive(Debug, Default, PartialEq, Eq)]
pub(crate) struct Found {
    /// The words with only the last menu in them.
    pub title: String,
    pub menu: Vec<String>,
    pub wait: String,
    pub see: Vec<String>,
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
    let (title, wait, see) = waited(&title).unwrap_or((title, String::new(), Vec::new()));
    Some(Found { title: title.trim().trim_end_matches('.').to_string(), menu, wait, see })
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
fn waited(words: &str) -> Option<(String, String, Vec<String>)> {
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
        Some((words[..from].trim().to_string(), capital(&time[..to]), vec![capital(then)]))
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn found(words: &str) -> (String, String, String, String) {
        let Found { title, menu, wait, see } = found_in(words).unwrap_or_else(|| panic!("{words}"));
        (title, menu.join("/"), wait, see.join("/"))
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
            ("Tools > Rain. The list > 4", "Rain. The list > 4", "Tools/Rain"),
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
        assert_eq!(part("Menu: Tools > Rain"), Some((Part::Menu, "Tools > Rain")));
        assert_eq!(part("**See:** it rains"), Some((Part::See, "it rains")));
        assert_eq!(part("wait:"), Some((Part::Wait, "")));
        assert_eq!(part("Seen: nothing"), None);
        assert_eq!(menus("`Tools` > Rain>\"Try It\" -> "), ["Tools", "Rain", "Try It"]);
    }
}
