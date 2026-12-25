//! Finds the lines that say what went wrong in what a command printed. Every tool has its own way, and a line that only
//! talks about errors, as "0 errors" does, isn't one.

/// These are never about anything else.
const SURE: [&str; 10] = [
    "npm err!",
    "is not recognized as an internal or external command",
    "conflict (",
    "failure: build failed",
    "traceback (most recent call last)",
    "unhandled exception",
    "panicked at",
    "the system cannot find the",
    "cannot find module",
    "no such file or directory",
];
/// A line that starts with one of these.
const STARTS: [&str; 5] = ["fatal:", "fail ", "failed ", "##[error]", "cmake error"];
/// "No error" and "0 error" say that all is well.
const NONE: [&str; 5] = ["0", "no", "without", "zero", "any"];

pub fn says_error(line: &str) -> bool {
    let lower = line.trim().to_lowercase();
    if SURE.iter().any(|it| lower.contains(it)) || STARTS.iter().any(|it| lower.starts_with(it)) {
        return true;
    }
    ["error", "exception"].iter().any(|word| lower.match_indices(word).any(|(at, _)| is_said(&lower, at, word)))
}

/// Whether the word at this place is the error itself: "error: …", "error TS2554: …", "[ERROR]" or "TypeError: …".
fn is_said(line: &str, at: usize, word: &str) -> bool {
    let (before, after) = (&line[..at], &line[at + word.len()..]);
    let last = before.split_whitespace().next_back().unwrap_or_default();
    let joined = before.ends_with(char::is_alphanumeric);
    if before.ends_with(['-', '_', '.', '/', '\\', '\'', '"', '`']) || (!joined && NONE.contains(&last)) {
        return false;
    }
    if after.starts_with(':')
        || (after.starts_with('[') && !joined)
        || (after.starts_with(']') && before.ends_with('['))
    {
        // "error:" in the middle of a path, as "C:\error:", is nothing anybody prints.
        return true;
    }
    // From here on only "error" itself, with something after it: "error C2065", "npm error code", "12:5  error  Missing".
    let Some(rest) = after.strip_prefix([' ', '\t']).filter(|_| !joined && word == "error") else { return false };
    let next = rest.split_whitespace().next().unwrap_or_default();
    let numbered = next.contains(|it: char| it.is_ascii_digit());
    let starts = before.trim().is_empty() || ["npm", "err", "pnpm", "yarn"].contains(&last);
    numbered || starts && ["in", "at", "code"].contains(&next) || last == "npm" || rest.starts_with([' ', '\t'])
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lines_that_say_what_went_wrong_are_found() {
        for line in [
            "src/weather/puddles.ts(41,17): error TS2554: Expected 2 arguments, but got 1.",
            "main.cpp(12): error C2065: 'x': undeclared identifier",
            "puddles.obj : error LNK2019: unresolved external symbol",
            "main.c:3:1: fatal error: rain.h: No such file or directory",
            "error[E0308]: mismatched types",
            "error: could not compile `town` (lib) due to 1 previous error",
            "Error: pictures/town/puddle-03.png is 4096 x 4096",
            "TypeError: Cannot read properties of undefined (reading 'rain')",
            "System.IO.FileNotFoundException: Could not load file",
            "ERROR in ./src/main.ts",
            "npm ERR! code ELIFECYCLE",
            "npm error code ENOENT",
            "[ERROR] The lamps are missing",
            "LogCook: Error: Couldn't cook the well",
            "  12:5  error  Missing semicolon  semi",
            "make: *** [rain] Error 2",
            "fatal: not a git repository (or any of the parent directories): .git",
            "'nmp' is not recognized as an internal or external command,",
            "CONFLICT (content): Merge conflict in src/rain.ts",
            "Traceback (most recent call last):",
            "FAIL src/rain.test.ts > it rains",
            "CMake Error at CMakeLists.txt:3 (message):",
        ] {
            assert!(says_error(line), "{line}");
        }
    }

    #[test]
    fn lines_that_only_talk_about_errors_arent() {
        for line in [
            "",
            "0 errors",
            "    0 Error(s)",
            "No error: all lamps are lit",
            "Found 2 errors in src/weather/puddles.ts",
            "Packed pictures/town/error.png",
            "Compiling src/error.rs",
            "error-handler.ts 4 kB",
            "error handling is on",
            "Finished without error",
            "Lantern Town is ready",
            "Terrorbird: 4 of 9",
        ] {
            assert!(!says_error(line), "{line}");
        }
    }
}
