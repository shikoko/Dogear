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
    /// The folder of the note it checks, as the agent wrote it.
    pub note: String,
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
            Line::Bullet(words) | Line::Numbered(words) => match branch(words) {
                Some(branch) if self.plan.steps().next().is_none() => self.plan.branch = branch,
                _ => self.step(words),
            },
            Line::Words(words) => self.words(words, indented, after),
        }
    }

    fn words(&mut self, words: &str, indented: bool, after: &[&str]) {
        let goes_on = self.joined || indented;
        if let Some(branch) = branch(words).filter(|_| self.plan.steps().next().is_none()) {
            self.plan.branch = branch;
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

/// "Branch: fix/a", however it's marked.
fn branch(words: &str) -> Option<String> {
    let words = plain(words).replace('`', "");
    let (name, branch) = words.split_once(':')?;
    let named = ["branch", "git branch"].contains(&name.trim().to_lowercase().as_str());
    let branch = branch.trim();
    (named && !branch.is_empty() && !branch.contains(char::is_whitespace)).then(|| branch.to_string())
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
    let words = plain(&words);
    let marked = ["Stop:", "STOP:", "stop:", "Stop.", "STOP."].iter().find_map(|mark| words.strip_prefix(mark));
    let mut made = Vec::new();
    let mut add = |text: &str, kind: Kind, commands: Vec<String>, note: &str| {
        let (text, mut found) = commands_in(text);
        found.extend(commands);
        if !text.is_empty() || !found.is_empty() {
            made.push(Step { key: String::new(), kind, text, commands: found, note: note.to_string() });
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
    let lower = words.to_ascii_lowercase();
    for (open, close) in [("[note:", ']'), ("(note:", ')')] {
        if let Some(from) = lower.find(open)
            && let Some(length) = words[from..].find(close)
        {
            let name = words[from + open.len()..from + length].replace('`', "").replace('\\', "/");
            let name = name.trim().trim_end_matches("/note.md").trim_end_matches("/note.json").trim_end_matches('/');
            let name = name.rsplit('/').next().unwrap_or_default().trim().to_string();
            let rest = format!("{} {}", words[..from].trim_end(), words[from + length + 1..].trim_start());
            return (rest.trim().to_string(), name);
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
mod tests {
    use super::*;

    /// Each section as "name: step | step", with S for a stop and Q for a question.
    fn outline(plan: &Plan) -> Vec<String> {
        let mark = |step: &Step| match step.kind {
            Kind::Step => step.text.clone(),
            Kind::Stop => format!("S {}", step.text),
            Kind::Ask => format!("Q {}", step.text),
        };
        let steps = |section: &Section| section.steps.iter().map(mark).collect::<Vec<_>>().join(" | ");
        plan.sections.iter().map(|section| format!("{}: {}", section.name, steps(section))).collect()
    }

    fn commands(plan: &Plan) -> Vec<Vec<String>> {
        plan.steps().map(|step| step.commands.clone()).collect()
    }

    #[test]
    fn a_plan_written_for_dogear() {
        let plan = read(
            "# Rainy evenings\n\nBranch: `feature/rain`\n\n## Build\n\n- Pull and build: `make game`\n\
             - [ ] Start the game\n- **Stop:** Tell me, so I can read the report\n\n## Your notes\n\n\
             - The bench is out of the doorway: `go 120 40` [note: 2026-12-24 184210 the-bench]\n\n\
             ## Questions\n\n1. Is the rain too heavy?\n2. Should lanterns go out?\n",
        );
        assert_eq!((plan.title.as_str(), plan.branch.as_str()), ("Rainy evenings", "feature/rain"));
        assert_eq!(
            outline(&plan),
            [
                "Build: Pull and build | Start the game | S Tell me, so I can read the report",
                "Your notes: The bench is out of the doorway",
                "Questions: Q Is the rain too heavy? | Q Should lanterns go out?",
            ]
        );
        assert_eq!(commands(&plan)[..4], [vec!["make game".to_string()], vec![], vec![], vec!["go 120 40".into()]]);
        assert_eq!(plan.steps().nth(3).unwrap().note, "2026-12-24 184210 the-bench");
    }

    #[test]
    fn a_plan_pasted_from_a_conversation() {
        let plan = read(
            "1. Build\n\n* Close the editor and build. If it fails, stop and send me the error.\n\n2. Try it on a copy\n\n\
             * Look only at the rain. Then tell me it’s done, so I can read its report before you go on.\n\
             * When I say it's fine, choose Use it.\n\nThis takes a minute.\n\n3. The walk\nStart (full screen)\n\n\
             * The lamps come on one by one.\n\nPeople\n\n* `talk baker` and `talk smith`: they mention the rain.\n\
             * `wish bread`, talk, say yes, `give coin`.\n* Bump into someone.\n\n\
             What I'd like to hear from you\n\n1. Is it too dark?\n2. Is 4.5 m far enough?\n\nSend anything odd as before.",
        );
        assert_eq!(
            outline(&plan),
            [
                "Build: Close the editor and build. If it fails, stop and send me the error.",
                "Try it on a copy: Look only at the rain. | S Then tell me it’s done, so I can read its report before you \
                 go on. | When I say it's fine, choose Use it.",
                "Start (full screen): The lamps come on one by one.",
                "People: They mention the rain. | `wish bread`, talk, say yes, `give coin`. | Bump into someone.",
                "What I'd like to hear from you: Q Is it too dark? | Q Is 4.5 m far enough?",
            ]
        );
        assert_eq!(plan.sections[1].about, "This takes a minute.");
        assert_eq!(plan.sections[4].about, "Send anything odd as before.");
        assert_eq!(commands(&plan)[5..7], [["talk baker", "talk smith"], ["wish bread", "give coin"]]);
    }

    #[test]
    fn long_steps_and_blocks_of_code_stay_together() {
        let plan = read("- Walk to the well\n  and look down.\n\n  It's deep.\n- Run this:\n\n```\none\ntwo\n```\n");
        assert_eq!(outline(&plan), [": Walk to the well and look down. It's deep. | Run this:"]);
        assert_eq!(commands(&plan)[1], ["one\ntwo"]);
    }

    #[test]
    fn commands_are_only_taken_out_where_the_sentence_still_makes_sense() {
        let step = |text: &str| {
            let (words, commands) = commands_in(text);
            (words, commands.len())
        };
        assert_eq!(step("The \"=\": `go 1 2`"), ("The \"=\"".into(), 1));
        assert_eq!(step("The menu opens. `menu`, `back`"), ("The menu opens.".into(), 2));
        assert_eq!(step("Commit it as `rain/4`."), ("Commit it as `rain/4`.".into(), 1));
        assert_eq!(step("`busy`: arms at their jobs"), ("Arms at their jobs".into(), 1));
        assert_eq!(step("`only this`"), (String::new(), 1));
        assert_eq!(step("An odd ` one"), ("An odd ` one".into(), 0));
    }

    #[test]
    fn a_note_can_be_given_by_its_path() {
        let (words, note) = linked("The bench (note: `C:\\Dogear\\Town\\2026 the-bench\\note.md`) is gone");
        assert_eq!((words.as_str(), note.as_str()), ("The bench is gone", "2026 the-bench"));
    }

    #[test]
    fn a_step_keeps_its_key_when_the_plan_grows() {
        let keys = |text: &str| read(text).steps().map(|step| step.key.clone()).collect::<Vec<_>>();
        let before = keys("## A\n- Pull\n- Look\n## B\n- Look");
        assert_eq!(before, ["pull", "look", "look (2)"]);
        assert_eq!(keys("## New\n- First\n## A\n-  pull\n- Look\n- Look")[1..], before);
    }

    #[test]
    fn nothing_to_test_is_no_plan() {
        assert_eq!(read("").steps().count(), 0);
        assert_eq!(read("Hello.\n\nHow are you?").steps().count(), 0);
        assert_eq!(read("# \n## \n- \n``` ").steps().count(), 0);
    }

    #[test]
    fn links_and_bold_are_only_their_words() {
        assert_eq!(plain("**Open** [the page](https://a.b/c) and `a**b`"), "Open the page and `a**b`");
        assert_eq!(plain("An [odd](one"), "An [odd](one");
    }
}
