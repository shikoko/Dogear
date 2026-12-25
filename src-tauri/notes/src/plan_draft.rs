//! A test plan's text while single steps of it change. Every line knows which change wrote it, and a change that would make
//! something else of another step isn't taken.

use std::ops::Range;

use crate::plan::{self, Line, Plan, Section, Step, line};

pub(crate) struct Draft {
    lines: Vec<Written>,
    /// What its lines end with.
    ending: &'static str,
    pub(crate) plan: Plan,
}

#[derive(Clone)]
struct Written {
    text: String,
    /// The change that wrote it, and which line of its step this is, both from 0. None if it was there.
    by: Option<(usize, usize)>,
    /// The heading of a section that a change took the last step out of.
    empty: bool,
}

fn read(lines: &[Written]) -> Plan {
    plan::read_all(&lines.iter().map(|line| line.text.as_str()).collect::<Vec<_>>().join("\n"))
}

/// The steps outside of these lines, each with its heading.
fn others(plan: &Plan, lines: &[Written], but: &Range<usize>) -> Vec<(String, String)> {
    let steps = plan.sections.iter().flat_map(|section| section.steps.iter().map(|step| (&section.name, &step.lines)));
    let text = |at: &Range<usize>| lines[at.clone()].iter().map(|line| line.text.as_str()).collect::<Vec<_>>();
    steps.filter(|(_, at)| !but.contains(&at.start)).map(|(name, at)| (name.clone(), text(at).join("\n"))).collect()
}

impl Draft {
    pub(crate) fn new(text: &str) -> Self {
        let text = text.trim_start_matches('\u{feff}');
        let ending = if text.contains("\r\n") { "\r\n" } else { "\n" };
        let lines: Vec<_> = text.lines().map(|line| Written { text: line.into(), by: None, empty: false }).collect();
        Self { plan: read(&lines), ending, lines }
    }

    pub(crate) fn text(&self) -> String {
        self.lines.iter().flat_map(|line| [line.text.as_str(), self.ending]).collect()
    }

    /// The change that wrote this line, and which line of its step it is.
    pub(crate) fn by(&self, line: usize) -> Option<(usize, usize)> {
        self.lines.get(line).and_then(|line| line.by)
    }

    /// Puts a step there, with the marks of the list it goes into: `beside` is a line of that. `step` is its text, `new` is
    /// what was read in it, and `marks` go at the end of its first line. False if that can't be done.
    pub(crate) fn put_step(
        &mut self,
        by: usize,
        place: Range<usize>,
        beside: usize,
        (step, new): (&str, &Step),
        marks: &str,
    ) -> bool {
        let beside = self.lines[beside].text.trim_end();
        let start = match line(beside) {
            // Beside these, an item without a number would make headings of them.
            Line::Numbered(words) => &beside[..beside.len() - words.len()],
            _ => "- ",
        };
        let own = step.lines().enumerate().skip(new.lines.start).take(new.lines.len());
        let written = own.map(|(number, text)| {
            let text = match line(text) {
                Line::Bullet(words) | Line::Numbered(words) if number == new.lines.start => {
                    format!("{start}{words}{marks}")
                }
                _ => text.trim_end().to_string(),
            };
            Written { text, by: Some((by, number)), empty: false }
        });
        let written = written.collect();
        self.put(place, written, true)
    }

    pub(crate) fn put_version(&mut self, by: usize, version: &str) -> bool {
        let line = Written { text: format!("Version: {version}"), by: Some((by, 0)), empty: false };
        self.put(self.plan.version_line.clone(), vec![line], false)
    }

    /// Takes a step out, and the heading over it if there's nothing else under that.
    pub(crate) fn take_out(&mut self, step: &Step) -> bool {
        let mut place = step.lines.clone();
        let only = |section: &&Section| {
            let has_name = !section.name.is_empty() && section.about.is_empty();
            has_name && !section.steps.is_empty() && section.steps.iter().all(|it| it.lines == place)
        };
        if let Some(heading) = self.plan.sections.iter().find(only).map(|section| section.lines.start) {
            if matches!(line(&self.lines[heading].text), Line::Heading(..)) {
                // Another change can still put a step there.
                self.lines[heading].empty = true;
            } else {
                // Words are only a heading while there's a list under them.
                place.start = heading;
            }
        }
        self.put(self.with_blank(place), Vec::new(), false)
    }

    /// Takes out the headings that no other change put a step under.
    pub(crate) fn tidy(&mut self) {
        let empty = self.plan.sections.iter().filter(|section| section.is_empty()).map(|section| section.lines.start);
        let empty: Vec<_> = empty.filter(|at| self.lines[*at].empty).collect();
        for at in empty.into_iter().rev() {
            self.lines.drain(self.with_blank(at..at + 1));
        }
        self.plan = read(&self.lines);
    }

    /// These lines, and the empty one after them if there's one before them too.
    fn with_blank(&self, lines: Range<usize>) -> Range<usize> {
        let is_blank = |at: usize| self.lines.get(at).is_some_and(|line| line.text.trim().is_empty());
        let both = is_blank(lines.end) && (lines.start == 0 || is_blank(lines.start - 1));
        lines.start..lines.end + usize::from(both)
    }

    /// Puts these lines there if they're read as one step, or as none, and every other step stays what it was.
    fn put(&mut self, place: Range<usize>, lines: Vec<Written>, is_step: bool) -> bool {
        let own = place.start..place.start + lines.len();
        let before = others(&self.plan, &self.lines, &place);
        let mut after = self.lines.clone();
        after.splice(place, lines);
        let plan = read(&after);
        let fits = plan.steps().any(|step| step.lines == own) == is_step && others(&plan, &after, &own) == before;
        if fits {
            (self.lines, self.plan) = (after, plan);
        }
        fits
    }
}
