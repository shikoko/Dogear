//! The command in a plan's `Run:` line. What you see is what runs, so it's kept exactly as it's written, and one with a
//! character that can't be seen doesn't run at all.

use crate::plan_parts::is_path;

/// More than this isn't read before it's run.
const LONGEST: usize = 1000;
/// Letters as far as Unicode knows, that look like nothing.
const BLANK: [char; 4] = ['\u{115f}', '\u{1160}', '\u{3164}', '\u{ffa0}'];
/// What a command can have besides letters, digits and what's on every keyboard.
const MARKS: &str = "“”‘’„«»–—…·•°€£§©®™×";

/// The command after `Run:`. It can stand between backticks, as other commands do.
pub(crate) fn command(said: &str) -> Vec<String> {
    let bare = said.strip_prefix('`').and_then(|it| it.strip_suffix('`')).filter(|it| !it.contains('`'));
    let command = bare.unwrap_or(said).trim();
    if command.is_empty() { Vec::new() } else { vec![command.to_string()] }
}

/// The first character that isn't what it looks like: one that can't be seen, or that turns the words around.
pub fn hidden(command: &str) -> Option<char> {
    let seen = |it: char| {
        let letter = it.is_alphanumeric() && !BLANK.contains(&it);
        (' '..='~').contains(&it) || letter || MARKS.contains(it)
    };
    command.chars().find(|it| !seen(*it))
}

/// What's wrong with what comes after `Run:`, for whoever wrote it.
pub(crate) fn mistakes(said: &str) -> Vec<String> {
    let Some(command) = command(said).pop() else {
        return vec!["There's nothing after \"Run:\". Write the command on the same line.".into()];
    };
    let mut found = Vec::new();
    let lower = command.to_lowercase();
    if ["[again:", "[again]", "[id:", "[note:", "[notes:"].iter().any(|it| lower.contains(it)) {
        found.push("Only the command goes after \"Run:\". Put what's in brackets at the end of the step.".into());
    }
    if command.contains('`') {
        found.push("Write one command after \"Run:\", without backticks in it. Another one gets its own line.".into());
    }
    if is_path(&command) {
        found.push("\"Run:\" is for a command in a terminal. For a way through a menu, write \"Menu:\".".into());
    }
    if let Some(it) = hidden(&command) {
        found.push(format!("The command has a character that can't be seen (U+{:04X}). Take it out.", u32::from(it)));
    }
    let length = command.chars().count();
    if length > LONGEST {
        found.push(format!(
            "The command is {length} letters long, and {LONGEST} is the most. Put it in a script, and run that."
        ));
    }
    found
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_command_is_kept_as_its_written() {
        for (said, kept) in [
            ("npm run build", "npm run build"),
            ("`npm run build`", "npm run build"),
            (
                "npm run  build -- --name=\"**a__b\" [x](y) > out.txt",
                "npm run  build -- --name=\"**a__b\" [x](y) > out.txt",
            ),
            ("`a` and `b`", "`a` and `b`"),
        ] {
            assert_eq!(command(said), [kept]);
        }
        assert!(command("").is_empty() && command("``").is_empty());
    }

    #[test]
    fn a_character_that_cant_be_seen_is_found() {
        for command in ["git pull && npm run build", "echo \"Ștefan – 東京\" %PATH% ^& 'é'", "a.exe /b C:\\c\\d_e~1"]
        {
            assert_eq!(hidden(command), None, "{command}");
        }
        // Nothing wide, a turn to the right, a new line, a tab, another kind of space, and a letter that's blank.
        for it in ['\u{200b}', '\u{202e}', '\n', '\t', '\u{a0}', '\u{3164}', '\u{feff}', '\u{2800}', '\u{e0061}'] {
            assert_eq!(hidden(&format!("git {it}pull")), Some(it));
        }
    }

    #[test]
    fn every_mistake_is_said() {
        assert_eq!(mistakes("git pull && npm run build > out.txt"), Vec::<String>::new());
        assert_eq!(mistakes("`git pull`"), Vec::<String>::new());
        for said in ["", "npm run a [again: new]", "`a` and `b`", "Tools > Lantern Town > Rain", "a\u{200b}b"] {
            assert_eq!(mistakes(said).len(), 1, "{said}: {:?}", mistakes(said));
        }
        assert_eq!(mistakes(&format!("echo {}", "a".repeat(1000))).len(), 1);
    }
}
