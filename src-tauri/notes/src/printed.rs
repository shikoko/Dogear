//! What a command prints, kept as plain lines in a text file. Colours are taken out, and of a line that's written over and
//! over, as progress is, only the last is kept.

use std::collections::VecDeque;
use std::fs::File;
use std::io::{BufRead, BufReader, BufWriter, Write};
use std::path::Path;

use serde::{Deserialize, Serialize};

use crate::error::Result;
use crate::says_error::says_error;

/// How much of the start and of the end is kept, so that a command that never stops printing can't fill the disk.
const START: usize = 16 * 1024 * 1024;
const END: usize = 4 * 1024 * 1024;
/// A line longer than this is cut into several.
const LONGEST_LINE: usize = 64 * 1024;
const MOST_ERRORS: usize = 500;
/// How many of the last lines you see while it runs.
const LAST: usize = 4;
/// How many lines you see of one that failed, before you ask for more, and how many letters of each.
const EXCERPT: usize = 7;
const EXCERPT_LETTERS: usize = 400;

/// A line of it, for showing.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Line {
    /// In the file, from 1.
    pub number: usize,
    pub text: String,
    /// It says what went wrong.
    pub error: bool,
}

/// What a command printed, once it ended.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Whole {
    pub lines: usize,
    /// The numbers of the lines in the file that say error.
    pub errors: Vec<usize>,
}

/// What a command is printing.
pub struct Printed {
    file: BufWriter<File>,
    /// How many bytes and lines the file has.
    kept: usize,
    lines: usize,
    errors: Vec<usize>,
    /// The line that isn't finished yet, as it came.
    line: Vec<u8>,
    last: VecDeque<String>,
    /// Once the file has enough of the start: the newest lines, and how many before them were left out.
    end: VecDeque<String>,
    end_size: usize,
    left_out: usize,
}

impl Printed {
    pub fn new(file: File) -> Self {
        Self {
            file: BufWriter::new(file),
            kept: 0,
            lines: 0,
            errors: Vec::new(),
            line: Vec::new(),
            last: VecDeque::new(),
            end: VecDeque::new(),
            end_size: 0,
            left_out: 0,
        }
    }

    pub fn take(&mut self, bytes: &[u8]) -> Result<()> {
        for part in bytes.split_inclusive(|byte| *byte == b'\n') {
            self.line.extend_from_slice(part);
            if part.ends_with(b"\n") {
                self.end_of_line()?;
            } else if self.line.len() > LONGEST_LINE {
                // Progress that's written over and over has no end of its own.
                match self.line.iter().rposition(|byte| *byte == b'\r') {
                    Some(at) if at > 0 => drop(self.line.drain(..at)),
                    _ => self.end_of_line()?,
                }
            }
        }
        Ok(())
    }

    fn end_of_line(&mut self) -> Result<()> {
        let line = clean(&std::mem::take(&mut self.line));
        if !line.trim().is_empty() {
            self.last.push_back(line.clone());
            keep_last(&mut self.last, LAST);
        }
        if self.kept < START { self.write(&line) } else { self.set_aside(line) }
    }

    fn write(&mut self, line: &str) -> Result<()> {
        writeln!(self.file, "{line}")?;
        self.kept += line.len() + 1;
        self.lines += 1;
        if self.errors.len() < MOST_ERRORS && says_error(line) {
            self.errors.push(self.lines);
        }
        Ok(())
    }

    fn set_aside(&mut self, line: String) -> Result<()> {
        self.end_size += line.len() + 1;
        self.end.push_back(line);
        while self.end_size > END
            && let Some(first) = self.end.pop_front()
        {
            self.end_size -= first.len() + 1;
            self.left_out += 1;
        }
        Ok(())
    }

    /// How many lines there are so far, with the ones that were left out.
    pub fn count(&self) -> usize {
        self.lines + self.left_out + self.end.len() + usize::from(!self.line.is_empty())
    }

    /// The newest lines, with the one that isn't finished.
    pub fn last(&self) -> Vec<Line> {
        let now = Some(clean(&self.line)).filter(|line| !line.trim().is_empty());
        let all: Vec<&String> = self.last.iter().chain(&now).collect();
        let line = |text: &&String| Line { number: 0, text: cut(text), error: false };
        all[all.len().saturating_sub(LAST)..].iter().map(line).collect()
    }

    /// It ended: writes what's left.
    pub fn finish(mut self) -> Result<Whole> {
        if !self.line.is_empty() {
            self.end_of_line()?;
        }
        let lines = self.count();
        if self.left_out > 0 {
            let words = format!("(It printed too much. Dogear left out {} lines here.)", self.left_out);
            self.write(&words)?;
        }
        for line in std::mem::take(&mut self.end) {
            self.write(&line)?;
        }
        self.file.flush()?;
        Ok(Whole { lines, errors: self.errors })
    }
}

/// The lines as you'd read them in a terminal.
fn clean(raw: &[u8]) -> String {
    let text = String::from_utf8_lossy(raw);
    let mut line = String::new();
    let mut letters = text.trim_end_matches(['\n', '\r']).chars().peekable();
    while let Some(letter) = letters.next() {
        match letter {
            // Back to the start of the line, to write over it.
            '\r' => line.clear(),
            '\u{8}' => drop(line.pop()),
            '\t' => line.push(letter),
            '\u{1b}' => match letters.next() {
                // A colour, or somewhere to go: "[31m", "[2K", "[1G".
                Some('[') => {
                    let mut numbers = String::new();
                    let end = loop {
                        match letters.next() {
                            Some(it) if ('@'..='~').contains(&it) => break it,
                            Some(it) => numbers.push(it),
                            None => break ' ',
                        }
                    };
                    if end == 'G' && ["", "0", "1"].contains(&numbers.as_str()) {
                        line.clear();
                    }
                }
                // A link, or the window's title, up to a bell or "\".
                Some(']') => {
                    while let Some(it) = letters.next() {
                        if it == '\u{7}' || (it == '\u{1b}' && letters.next_if_eq(&'\\').is_some()) {
                            break;
                        }
                    }
                }
                Some('(' | ')') => drop(letters.next()),
                _ => {}
            },
            it if it.is_control() => {}
            it => line.push(it),
        }
    }
    line.trim_end().to_string()
}

fn keep_last<T>(lines: &mut VecDeque<T>, count: usize) {
    lines.drain(..lines.len().saturating_sub(count));
}

fn cut(text: &str) -> String {
    match text.char_indices().nth(EXCERPT_LETTERS) {
        Some((at, _)) => format!("{}…", &text[..at]),
        None => text.to_string(),
    }
}

/// `count` lines of the file, starting at this one.
pub fn lines_of(file: &Path, from: usize, count: usize) -> Result<Vec<String>> {
    let lines = BufReader::new(File::open(file)?).lines().skip(from.saturating_sub(1)).take(count);
    Ok(lines.collect::<std::io::Result<_>>()?)
}

/// What you see of it before you ask for more: from the first error if it failed, or its end. Only the last line if it
/// worked.
pub fn excerpt(file: &Path, whole: &Whole, failed: bool) -> Result<Vec<Line>> {
    let first = whole.errors.first().filter(|_| failed);
    let numbered = |number: usize, text: &str| Line { number, text: cut(text), error: whole.errors.contains(&number) };
    let mut lines: VecDeque<Line> = match first {
        Some(error) => {
            let from = error.saturating_sub(1).max(1);
            let lines = lines_of(file, from, EXCERPT)?;
            lines.iter().enumerate().map(|(at, text)| numbered(from + at, text)).collect()
        }
        None => {
            let mut last = VecDeque::new();
            for (at, text) in BufReader::new(File::open(file)?).lines().enumerate() {
                let text = text?;
                if !text.trim().is_empty() || (failed && !last.is_empty()) {
                    last.push_back(numbered(at + 1, &text));
                    // With room for empty lines at the end, which are left out below.
                    keep_last(&mut last, if failed { 4 * EXCERPT } else { 1 });
                }
            }
            last
        }
    };
    while lines.back().is_some_and(|line| line.text.trim().is_empty()) {
        lines.pop_back();
    }
    if first.is_none() {
        keep_last(&mut lines, EXCERPT);
    }
    while lines.front().is_some_and(|line| line.text.trim().is_empty()) {
        lines.pop_front();
    }
    Ok(lines.into())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// What's kept of this, and the numbers of its errors.
    fn kept(bytes: &[u8]) -> (String, Whole) {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("1.txt");
        let mut printed = Printed::new(File::create(&path).unwrap());
        // In pieces that end anywhere.
        bytes.chunks(3).for_each(|part| printed.take(part).unwrap());
        let whole = printed.finish().unwrap();
        (std::fs::read_to_string(path).unwrap(), whole)
    }

    #[test]
    fn colours_and_progress_are_taken_out() {
        let (text, whole) = kept(
            "\u{1b}[32m✓\u{1b}[0m built\r\n10%\r20%\r100%\n\u{1b}]0;title\u{7}Ștefan \u{1b}]8;;http://a\u{1b}\\a link\u{1b}]8;;\u{1b}\\\n\
             one\u{1b}[2K\u{1b}[1Gtwo\n\tab\u{8}c\n\nthe end"
                .as_bytes(),
        );
        assert_eq!(text, "✓ built\n100%\nȘtefan a link\ntwo\n\tac\n\nthe end\n");
        assert_eq!(whole, Whole { lines: 7, errors: vec![] });
        // Letters from an old Windows program.
        assert_eq!(kept(b"caf\x82\n").0, "caf\u{fffd}\n");
    }

    #[test]
    fn a_line_thats_written_over_without_end_stays_small() {
        let progress: String = (0..40_000).map(|n| format!("\rfile {n}")).collect();
        let (text, whole) = kept(progress.as_bytes());
        assert_eq!((text.as_str(), whole.lines), ("file 39999\n", 1));
        assert_eq!(kept(&[b'a'; LONGEST_LINE * 2]).1.lines, 2);
    }

    #[test]
    fn the_start_and_the_end_of_a_very_long_one_are_kept() {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("1.txt");
        let mut printed = Printed::new(File::create(&path).unwrap());
        let many = "a line that says nothing much, again and again\n".repeat(1000);
        for _ in 0..700 {
            printed.take(many.as_bytes()).unwrap();
        }
        printed.take(b"error: at the end").unwrap();
        assert_eq!(printed.count(), 700_001);
        assert_eq!(printed.last().last().unwrap().text, "error: at the end");
        let whole = printed.finish().unwrap();
        let text = std::fs::read_to_string(&path).unwrap();
        assert!(text.len() < START + END + 1000, "{}", text.len());
        assert!(text.contains("Dogear left out") && text.ends_with("again\nerror: at the end\n"));
        assert_eq!((whole.lines, whole.errors.as_slice()), (700_001, &[text.lines().count()][..]));
        assert_eq!(lines_of(&path, whole.errors[0], 5).unwrap(), ["error: at the end"]);
    }

    fn excerpt_of(text: &str, failed: bool) -> Vec<(usize, String, bool)> {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("1.txt");
        let mut printed = Printed::new(File::create(&path).unwrap());
        printed.take(text.as_bytes()).unwrap();
        let whole = printed.finish().unwrap();
        excerpt(&path, &whole, failed).unwrap().into_iter().map(|it| (it.number, it.text, it.error)).collect()
    }

    #[test]
    fn you_see_the_first_error_or_the_end() {
        let many: String = (1..=30).map(|n| format!("line {n}\n")).collect();
        let text = format!("{many}a.ts(1,2): error TS1: no\n\nFound 1 error\n\n\n");
        let found = excerpt_of(&text, true);
        assert_eq!(found.iter().map(|it| it.0).collect::<Vec<_>>(), [30, 31, 32, 33]);
        assert!(found[1].2 && !found[3].2);
        assert_eq!(excerpt_of(&text, false), [(33, "Found 1 error".into(), false)]);
        let end = excerpt_of(&format!("{many}\n\n"), true);
        assert_eq!((end.len(), end[0].0, end[6].0), (EXCERPT, 24, 30));
        assert_eq!(excerpt_of("", true), []);
        assert!(excerpt_of(&"a".repeat(1000), false)[0].1.ends_with("a…"));
    }
}
