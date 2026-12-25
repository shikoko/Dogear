//! How a command from a test plan went, in words for your coding agent.

use std::fs;
use std::path::Path;

use crate::runs::{Run, State};

/// One that failed is given whole if it printed no more lines than this. Of a longer one there are the lines that say
/// error, and its end.
const LONG: usize = 60;
const MOST_ERRORS: usize = 20;
const THE_END: usize = 20;
/// How much there is of one that worked.
const SHORT: usize = 5;
const LONGEST_LINE: usize = 400;

/// "3 s", "1 min 42 s" or "1 h 5 min"
pub fn took(seconds: u64) -> String {
    match (seconds / 3600, seconds / 60 % 60, seconds % 60) {
        (0, 0, seconds) => format!("{seconds} s"),
        (0, minutes, seconds) => format!("{minutes} min {seconds} s"),
        (hours, minutes, _) => format!("{hours} h {minutes} min"),
    }
}

/// Windows says that a program crashed with a number that only looks right this way: 0xC0000005.
fn code_in_words(code: i32) -> String {
    if (0..0x1_0000).contains(&code) { code.to_string() } else { format!("0x{code:08X}") }
}

/// For an agent that can't open the file.
pub fn away(run: &Run, file: &Path) -> String {
    in_words(run, file).replace(&all_of_it(file), "\nAll of it is on the person's PC.")
}

fn all_of_it(file: &Path) -> String {
    format!("\nAll of it: {}", file.display())
}

/// `file` has what it printed.
pub fn in_words(run: &Run, file: &Path) -> String {
    if !run.words.is_empty() {
        return run.words.clone();
    }
    let (command, took) = (&run.command, took(run.seconds));
    let on = if run.branch.is_empty() { String::new() } else { format!(" on {}", run.branch) };
    let place = format!("in {}{on}", run.folder);
    let mut words = match run.state {
        State::Running => return format!("`{command}` is still running, {place}."),
        State::Worked => format!("`{command}` worked, in {took}."),
        State::Failed => {
            let code = run.code.map(|code| format!(", with code {}", code_in_words(code))).unwrap_or_default();
            format!("`{command}` failed after {took}{code}, {place}.")
        }
        State::Stopped => format!("`{command}` was stopped after {took}, {place}."),
    };
    if run.lines == 0 {
        return words + "\nIt printed nothing.";
    }
    let printed = fs::read_to_string(file).unwrap_or_default();
    let mut lines: Vec<&str> = printed.lines().collect();
    while lines.last().is_some_and(|line| line.trim().is_empty()) {
        lines.pop();
    }
    let (whole, end) = if run.state == State::Worked { (SHORT, SHORT) } else { (LONG, THE_END) };
    if lines.len() <= whole {
        return words + "\nIt printed:" + &indented(&lines);
    }
    words += &format!("\nIt printed {} lines", run.lines);
    let errors: Vec<_> =
        run.errors.iter().filter_map(|at| Some(format!("line {at}: {}", lines.get(at - 1)?))).collect();
    if errors.is_empty() || run.state == State::Worked {
        words += ", and ended with:";
    } else {
        let more = errors.len().saturating_sub(MOST_ERRORS);
        let errors: Vec<_> = errors.iter().take(MOST_ERRORS).map(String::as_str).collect();
        words += &format!(", and these say error:{}", indented(&errors));
        words += &if more > 0 { format!("\n  and {more} more\n") } else { "\n".into() };
        words += "It ended with:";
    }
    words + &indented(&lines[lines.len() - end..]) + &all_of_it(file)
}

/// Each on a line of its own, set in, so that it can't be taken for the words around it.
fn indented(lines: &[&str]) -> String {
    let cut = |line: &str| match line.char_indices().nth(LONGEST_LINE) {
        Some((at, _)) => format!("{}…", &line[..at]),
        None => line.to_string(),
    };
    lines.iter().map(|line| format!("\n{}", format!("  {}", cut(line)).trim_end())).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn told(state: State, printed: &str, errors: &[usize]) -> String {
        let folder = tempfile::tempdir().unwrap();
        let file = folder.path().join("1.txt");
        fs::write(&file, printed).unwrap();
        let run = Run {
            command: "npm run build".into(),
            folder: "D:\\Town".into(),
            branch: "main".into(),
            state,
            code: (state == State::Failed).then_some(2),
            seconds: 102,
            lines: printed.lines().count(),
            errors: errors.to_vec(),
            ..Run::default()
        };
        in_words(&run, &file).replace(&file.display().to_string(), "1.txt")
    }

    #[test]
    fn a_time_is_said_as_you_would() {
        assert_eq!([3, 102, 3600, 3900].map(took), ["3 s", "1 min 42 s", "1 h 0 min", "1 h 5 min"]);
        assert_eq!([2, -1_073_741_819].map(code_in_words), ["2", "0xC0000005"]);
    }

    #[test]
    fn a_short_output_is_given_whole() {
        assert_eq!(
            told(State::Worked, "one\ntwo\n", &[]),
            "`npm run build` worked, in 1 min 42 s.\nIt printed:\n  one\n  two"
        );
        assert_eq!(
            told(State::Failed, "error: no\n\n    at a\n\n", &[1]),
            "`npm run build` failed after 1 min 42 s, with code 2, in D:\\Town on main.\nIt printed:\n  error: no\n\n      at a"
        );
        assert!(
            told(State::Stopped, "", &[])
                .ends_with("was stopped after 1 min 42 s, in D:\\Town on main.\nIt printed nothing.")
        );
        assert_eq!(told(State::Running, "one", &[]), "`npm run build` is still running, in D:\\Town on main.");
    }

    #[test]
    fn of_a_long_one_only_what_matters() {
        let lines: Vec<String> = (1..=100).map(|n| format!("line {n}")).collect();
        let printed = lines.join("\n");
        let worked = told(State::Worked, &printed, &[7]);
        assert!(worked.contains("\nIt printed 100 lines, and ended with:\n  line 96\n"), "{worked}");
        assert!(worked.ends_with("\n  line 100\nAll of it: 1.txt"), "{worked}");
        let failed = told(State::Failed, &printed, &(1..=30).collect::<Vec<_>>());
        assert!(failed.contains("It printed 100 lines, and these say error:\n  line 1: line 1\n  line 2"), "{failed}");
        assert!(failed.contains("line 20: line 20\n  and 10 more\nIt ended with:\n  line 81\n"), "{failed}");
        assert!(told(State::Failed, &printed, &[]).contains("100 lines, and ended with:\n  line 81\n"));
    }
}
