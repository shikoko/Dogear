//! A test plan, as it's read from the Markdown your coding agent wrote, or from what you pasted. It's read kindly:
//! whatever isn't understood is still shown, as words.

use std::collections::HashMap;

use serde::Serialize;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    /// Something to do or to look at.
    #[default]
    Step,
    /// Tell the agent how it went before you go on.
    Stop,
    /// A question to answer.
    Ask,
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize)]
pub struct Step {
    /// Stays the same when the plan is written again with this step in it.
    pub key: String,
    pub kind: Kind,
    /// Commands in the middle of a sentence are still in it, between backticks.
    pub text: String,
    /// What there is to copy, in order.
    pub commands: Vec<String>,
    /// The folder of the note it checks.
    pub note: String,
    /// Why it has to be tested again, as the agent wrote it. New words open the step again.
    pub again: String,
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize)]
pub struct Section {
    pub name: String,
    /// Sentences that aren't steps.
    pub about: String,
    pub steps: Vec<Step>,
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize)]
pub struct Plan {
    pub title: String,
    pub branch: String,
    /// The version of the app to test, as the app says it.
    pub version: String,
    pub sections: Vec<Section>,
}

impl Plan {
    pub fn steps(&self) -> impl DoubleEndedIterator<Item = &Step> {
        self.sections.iter().flat_map(|section| &section.steps)
    }
}

/// A line that isn't empty, by what it starts with.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Line<'a> {
    Heading(usize, &'a str),
    Bullet(&'a str),
    Numbered(&'a str),
    Words(&'a str),
}

pub(crate) fn line(text: &str) -> Line<'_> {
    let text = text.trim();
    let level = text.bytes().take_while(|byte| *byte == b'#').count();
    if let Some(words) = text.get(level..).filter(|_| (1..=6).contains(&level)).and_then(|it| it.strip_prefix(' ')) {
        return Line::Heading(level, words.trim_end_matches('#').trim());
    }
    if let Some(words) = ["- ", "* ", "+ ", "• ", "– "].iter().find_map(|mark| text.strip_prefix(mark)) {
        let words = words.trim_start();
        let unticked = ["[ ]", "[x]", "[X]"].iter().find_map(|tick| words.strip_prefix(tick));
        return Line::Bullet(unticked.unwrap_or(words).trim_start());
    }
    let digits = text.bytes().take_while(u8::is_ascii_digit).count();
    if (1..=3).contains(&digits)
        && let Some(words) = text[digits..].strip_prefix(". ").or_else(|| text[digits..].strip_prefix(") "))
    {
        return Line::Numbered(words.trim_start());
    }
    Line::Words(text)
}

/// Reads a plan. One without any steps in it has none.
pub fn read(text: &str) -> Plan {
    let mut reading = Reading::default();
    // PowerShell starts files with an invisible mark.
    let lines: Vec<&str> = text.trim_start_matches('\u{feff}').lines().collect();
    let mut fence: Option<Vec<&str>> = None;
    for (at, raw) in lines.iter().enumerate() {
        if raw.trim_start().starts_with("```") {
            match fence.take() {
                Some(code) => reading.command(&code.join("\n")),
                None => fence = Some(Vec::new()),
            }
        } else if let Some(code) = &mut fence {
            code.push(raw.trim());
        } else if raw.trim().is_empty() {
            reading.joined = false;
        } else {
            let indented = raw.starts_with([' ', '\t']);
            reading.line(line(raw), indented, &lines[at + 1..]);
        }
    }
    // A plan that ends in the middle of one.
    if let Some(code) = fence {
        reading.command(&code.join("\n"));
    }
    reading.finish()
}

#[derive(Default)]
struct Reading {
    plan: Plan,
    /// The line before belongs to a step, so words right after it do too.
    joined: bool,
}

impl Reading {
    fn line(&mut self, line: Line, indented: bool, after: &[&str]) {
        match line {
            // The title, unless something came before it.
            Line::Heading(1, words) if self.plan.title.is_empty() && self.plan.sections.is_empty() => {
                self.plan.title = plain(words);
            }
            Line::Heading(_, words) => self.section(words),
            Line::Numbered(words) if starts_a_section(after) => self.section(words),
            Line::Bullet(words) | Line::Numbered(words) => {
                if !self.is_about_the_build(words) {
                    self.step(words);
                }
            }
            Line::Words(words) => self.words(words, indented, after),
        }
    }

    /// "Branch: fix/a" and "Version: 0.4.12", before the first step.
    fn is_about_the_build(&mut self, words: &str) -> bool {
        if self.plan.steps().next().is_some() {
            return false;
        }
        if let Some(branch) = named(words, &["branch", "git branch"]) {
            self.plan.branch = branch;
        } else if let Some(version) = named(words, &["version", "build version"]) {
            self.plan.version = version;
        } else {
            return false;
        }
        true
    }

    fn words(&mut self, words: &str, indented: bool, after: &[&str]) {
        let goes_on = self.joined || indented;
        if self.is_about_the_build(words) {
            self.joined = false;
        } else if let Some(step) = self.last_step().filter(|_| goes_on) {
            step.text += &format!(" {words}");
            self.joined = true;
        } else if !words.ends_with(['.', '!']) && has_items(after) {
            self.section(words);
        } else {
            let section = self.last_section();
            section.about = format!("{}\n{}", section.about, plain(words)).trim().to_string();
        }
    }

    fn section(&mut self, words: &str) {
        let name = plain(words).trim_end_matches(':').trim().to_string();
        self.plan.sections.push(Section { name, ..Section::default() });
        self.joined = false;
    }

    fn step(&mut self, words: &str) {
        self.last_section().steps.push(Step { text: words.to_string(), ..Step::default() });
        self.joined = true;
    }

    /// A block of code belongs to the step before it.
    fn command(&mut self, code: &str) {
        let code = code.trim().to_string();
        if !code.is_empty() {
            if self.last_step().is_none() {
                self.step("");
            }
            self.last_step().into_iter().for_each(|step| step.commands.push(code.clone()));
        }
        self.joined = false;
    }

    fn last_section(&mut self) -> &mut Section {
        if self.plan.sections.is_empty() {
            self.plan.sections.push(Section::default());
        }
        let last = self.plan.sections.len() - 1;
        &mut self.plan.sections[last]
    }

    fn last_step(&mut self) -> Option<&mut Step> {
        self.plan.sections.last_mut()?.steps.last_mut()
    }

    /// Now that every step has all its words, finds what's in them.
    fn finish(mut self) -> Plan {
        let mut seen: HashMap<String, usize> = HashMap::new();
        for section in &mut self.plan.sections {
            let asks = is_questions(&section.name);
            let steps = std::mem::take(&mut section.steps);
            section.steps = steps.into_iter().flat_map(|step| understood(step, asks)).collect();
            for step in &mut section.steps {
                let words = step.text.split_whitespace().collect::<Vec<_>>().join(" ").to_lowercase();
                let words = if words.is_empty() { step.commands.join(" ") } else { words };
                let times = seen.entry(words.clone()).or_default();
                *times += 1;
                step.key = if *times == 1 { words } else { format!("{words} ({times})") };
            }
        }
        // A heading with nothing under it, as "5. The walk" is just before "Start".
        self.plan.sections.retain(|section| !section.steps.is_empty() || !section.about.is_empty());
        self.plan
    }
}

/// A list comes next, so the words before it are its heading.
fn has_items(after: &[&str]) -> bool {
    let next = after.iter().position(|raw| !raw.trim().is_empty());
    next.is_some_and(|at| match line(after[at]) {
        Line::Bullet(_) => true,
        Line::Numbered(_) => !starts_a_section(&after[at + 1..]),
        _ => false,
    })
}

/// "1. Build" with bullets under it is a section, and "1. Is it too dark?" is an item.
fn starts_a_section(after: &[&str]) -> bool {
    let mut next = after.iter().filter(|raw| !raw.trim().is_empty()).map(|raw| line(raw));
    match next.next() {
        Some(Line::Bullet(_)) => true,
        // A heading of its own, right under this one.
        Some(Line::Words(_)) => matches!(next.next(), Some(Line::Bullet(_))),
        _ => false,
    }
}

/// What a line like "Branch: fix/a" gives, however it's marked.
fn named(words: &str, names: &[&str]) -> Option<String> {
    let words = plain(words).replace('`', "");
    let (name, value) = words.split_once(':')?;
    let value = value.trim();
    let is_it = names.contains(&name.trim().to_lowercase().as_str());
    (is_it && !value.is_empty() && !value.contains(char::is_whitespace)).then(|| value.to_string())
}

fn is_questions(name: &str) -> bool {
    let name = name.to_lowercase();
    ["question", "hear from you", "your answer", "your opinion", "what you think"].iter().any(|it| name.contains(it))
}

/// Phrases that mean "wait for me", for a plan that doesn't mark its stops.
const WAITS: [&str; 6] =
    ["tell me it's done", "tell me when", "before you go on", "before going on", "wait for me", "wait for my"];

/// A step with its commands, its note and its kind taken out of its words. A sentence at its end that asks you to stop
/// becomes a stop of its own.
fn understood(step: Step, asks: bool) -> Vec<Step> {
    let (words, note) = linked(&step.text);
    let (words, again) = said_aside(&words, "again");
    let words = plain(&words);
    let marked = ["Stop:", "STOP:", "stop:", "Stop.", "STOP."].iter().find_map(|mark| words.strip_prefix(mark));
    let mut made = Vec::new();
    let mut add = |text: &str, kind: Kind, commands: Vec<String>, note: &str| {
        let (text, mut found) = commands_in(text);
        found.extend(commands);
        if !text.is_empty() || !found.is_empty() {
            let (note, again) = (note.to_string(), again.clone());
            made.push(Step { key: String::new(), kind, text, commands: found, note, again });
        }
    };
    if asks {
        add(&words, Kind::Ask, step.commands, &note);
    } else if let Some(rest) = marked.filter(|rest| !rest.trim().is_empty()) {
        add(rest, Kind::Stop, step.commands, &note);
    } else if words.starts_with("Stop here") {
        add(&words, Kind::Stop, step.commands, &note);
    } else if let Some(at) = last_sentence(&words).filter(|at| waits(&words[*at..])) {
        add(&words[..at], Kind::Step, step.commands, &note);
        add(&words[at..], Kind::Stop, Vec::new(), "");
    } else {
        add(&words, Kind::Step, step.commands, &note);
    }
    made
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

/// "The bench [note: 2026-12-24 184210 the-bench]" is about that note. A path to it will do too.
pub(crate) fn linked(words: &str) -> (String, String) {
    let (rest, name) = said_aside(words, "note");
    let name = name.replace('`', "").replace('\\', "/");
    let name = name.trim().trim_end_matches("/note.md").trim_end_matches("/note.json").trim_end_matches('/');
    (rest, name.rsplit('/').next().unwrap_or_default().trim().to_string())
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

/// Without Markdown's marks for bold and links. What's between backticks stays as it is.
fn plain(words: &str) -> String {
    let mut parts: Vec<String> = words.trim().split('`').map(str::to_string).collect();
    for part in parts.iter_mut().step_by(2) {
        *part = without_links(&part.replace("**", "").replace("__", ""));
    }
    parts.join("`").trim().to_string()
}

/// "[words](address)" is only the words.
fn without_links(words: &str) -> String {
    let Some(middle) = words.find("](") else { return words.to_string() };
    let (Some(open), Some(close)) = (words[..middle].rfind('['), words[middle..].find(')')) else {
        return words.to_string();
    };
    format!("{}{}{}", &words[..open], &words[open + 1..middle], without_links(&words[middle + close + 1..]))
}

/// Takes the commands out of a step's words. One in the middle of a sentence is also left in it, or the sentence
/// wouldn't make sense.
fn commands_in(words: &str) -> (String, Vec<String>) {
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

fn capital(words: &str) -> String {
    let mut letters = words.chars();
    letters.next().map(|first| first.to_uppercase().chain(letters).collect()).unwrap_or_default()
}

#[cfg(test)]
#[path = "plan_tests.rs"]
mod tests;
