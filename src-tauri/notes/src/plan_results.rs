//! What goes back to your coding agent: how a test plan went, in words, and the notes that go with it.

use std::collections::BTreeMap;
use std::path::Path;

use serde::Serialize;

use crate::error::{Error, Result};
use crate::note::Status;
use crate::plan::{Kind, Section, Step};
use crate::plan_answers::{Answer, Verdict};
use crate::plans::ListedPlan;
use crate::run_words;
use crate::runs::{commands, run_of};
use crate::store::{Listed, Store};

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Results {
    /// The plan they're about.
    pub name: String,
    pub text: String,
    /// The new notes in it. They're the agent's once it has this.
    pub notes: Vec<String>,
}

pub(crate) const START_WITH: &str =
    "Start each note with its file: note.md says where the pictures are and what to do when it's fixed.";

impl Store {
    /// How a plan went so far. Without a name it's the project's newest.
    pub fn results(&self, project: &str, name: Option<&str>) -> Result<Results> {
        let plan = match name {
            Some(name) => self.plan(project, name)?,
            None => self
                .plans()
                .into_iter()
                .find(|plan| plan.project == project)
                .ok_or_else(|| Error::said(format!("There's no test plan for {project}.")))?,
        };
        if !plan.unreadable.is_empty() {
            return Err(Error::said(plan.unreadable));
        }
        let notes: Vec<_> = self.list().into_iter().filter(|note| note.project == project).collect();
        Ok(results(&plan, &notes, &self.runs_in_words(&plan)))
    }

    /// How a step's commands went, by the step's key. Only for steps with one you ran.
    fn runs_in_words(&self, plan: &ListedPlan) -> BTreeMap<String, String> {
        let runs = self.runs(&plan.project, &plan.name);
        let in_words = |step: &Step| {
            let of_step = commands(step).filter_map(|command| run_of(&runs, step, command));
            let file = |number: u32| self.printed_file(&plan.project, &plan.name, number).unwrap_or_default();
            let words: Vec<_> = of_step.map(|run| run_words::in_words(run, &file(run.number))).collect();
            (step.key.clone(), words.join("\n"))
        };
        plan.plan.steps().map(in_words).filter(|(_, words)| !words.is_empty()).collect()
    }
}

/// `notes` are the project's. `runs` say how the commands of a step went, by its key.
fn results(plan: &ListedPlan, notes: &[Listed], runs: &BTreeMap<String, String>) -> Results {
    let made: Vec<&Listed> = notes.iter().filter(|it| it.note.plan == plan.name).collect();
    let finished = plan.steps().all(|step| plan.answers.contains_key(&step.key));
    let title = [&plan.plan.title, &plan.plan.branch, &plan.name].into_iter().find(|it| !it.is_empty());
    let mut text = format!(
        "Here's how the test plan \"{}\"{} went{}, from Dogear.\nThe plan: {}\n",
        title.map_or("", String::as_str),
        if plan.plan.version.is_empty() { String::new() } else { format!(" for {}", plan.plan.version) },
        if finished || plan.ended { "" } else { " so far" },
        plan.file.display()
    );
    if plan.ended && !finished {
        text += "I ended this plan before its last step. Go on without what says \"not yet\".\n";
    }
    for section in &plan.plan.sections {
        if !plan.steps_in(section).is_empty() {
            text += &format!("\n{}\n", in_words(plan, section, notes, &made, runs));
        }
    }
    let new: Vec<_> =
        made.iter().filter(|it| it.note.status == Status::New && it.unreadable.is_empty()).copied().collect();
    // The ones that say what's wrong at a step are there already.
    let said: Vec<_> = plan
        .steps()
        .filter(|step| plan.answers.get(&step.key).is_some_and(|answer| answer.verdict == Verdict::Wrong))
        .filter_map(|step| note_of(step, notes, &made))
        .map(|it| &it.id)
        .collect();
    let aside: Vec<_> = new.iter().filter(|it| !said.contains(&&it.id)).collect();
    if !aside.is_empty() {
        text += "\nAlso noted on the way:\n";
        for it in aside {
            text += &format!("- \"{}\"\n  {}\n", it.note.text, page_of(&it.folder));
        }
    }
    let waiting = plan.steps().find(|step| !plan.ended && !plan.answers.contains_key(&step.key));
    if let Some(step) = waiting.filter(|step| step.kind == Kind::Stop) {
        text += &format!("\nI've stopped at \"{}\" Tell me when I can go on.\n", sentence(&step.text));
    }
    if text.contains(&page_of(Path::new(""))) {
        text += &format!("\n{START_WITH}\n");
    }
    Results { name: plan.name.clone(), text, notes: new.iter().map(|it| it.id.clone()).collect() }
}

/// The note that says what's wrong at a step: the newest made there, or the one it checks.
fn note_of<'a>(step: &Step, notes: &'a [Listed], made: &[&'a Listed]) -> Option<&'a Listed> {
    let own = made.iter().find(|it| step.is(&it.note.step)).copied();
    own.or_else(|| notes.iter().find(|it| !step.note.is_empty() && it.id == step.note))
}

fn page_of(folder: &Path) -> String {
    folder.join("note.md").display().to_string()
}

fn sentence(text: &str) -> String {
    if text.ends_with(['.', '!', '?']) { text.to_string() } else { format!("{text}.") }
}

/// A section where everything went well, or that you haven't started, takes one line. Not if you ran a command there.
fn in_words(
    plan: &ListedPlan,
    section: &Section,
    notes: &[Listed],
    made: &[&Listed],
    runs: &BTreeMap<String, String>,
) -> String {
    let name = if section.name.is_empty() { "Steps" } else { &section.name };
    let steps = plan.steps_in(section);
    let count = steps.len();
    let s = if count == 1 { "" } else { "s" };
    let answers: Vec<_> = steps.iter().map(|step| plan.answers.get(&step.key)).collect();
    let fine = |answer: &Option<&Answer>| answer.is_some_and(|it| it.verdict == Verdict::Done && it.text.is_empty());
    let ran = steps.iter().any(|step| runs.contains_key(&step.key));
    if !ran && answers.iter().all(fine) {
        return format!("{name}: all done ({count} step{s}).");
    }
    if !ran && answers.iter().all(Option::is_none) {
        return format!("{name}: not yet ({count} step{s}).");
    }
    let mut words = format!("{name}:");
    for (step, answer) in steps.into_iter().zip(answers) {
        words += &format!("\n- {}", step_in_words(step, answer, notes, made));
        if let Some(how) = runs.get(&step.key) {
            words += &format!("\n  {}", indented(how));
        }
    }
    words
}

fn step_in_words(step: &Step, answer: Option<&Answer>, notes: &[Listed], made: &[&Listed]) -> String {
    let mut what = step.in_words(", ");
    if step.of > 1 {
        what += &format!(" [note: {}]", step.note);
    }
    let Some(answer) = answer else {
        let again = if step.again.is_empty() { "" } else { " (to test again)" };
        return format!("Not yet{again}: {what}");
    };
    match (step.kind, answer.verdict) {
        (_, Verdict::Skipped) => format!("Skipped: {what}"),
        (_, Verdict::Done) if answer.text.is_empty() => format!("Done: {what}"),
        (Kind::Step, Verdict::Done) if !step.asks.is_empty() => {
            format!("Done: {what}\n  {} {}.", step.asks, answer.text)
        }
        (_, Verdict::Done) => format!("{what}\n  My answer: {}", indented(&answer.text)),
        (_, Verdict::Wrong) => {
            let known = if answer.told { " (I told you before)" } else { "" };
            let page = note_of(step, notes, made).map(|it| format!("\n  {}", page_of(&it.folder))).unwrap_or_default();
            format!("Wrong{known}: {what}\n  \"{}\"{page}", indented(&answer.text))
        }
    }
}

fn indented(text: &str) -> String {
    text.lines().collect::<Vec<_>>().join("\n  ")
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::note::Note;
    use crate::runs::{Run, State};
    use chrono::Local;
    use std::io::Write;

    const PLAN: &str = "# Rain\nVersion: 0.4.12\n## Build\n- Pull\n- Build\n## Copy\n- Look only at the rain\n- Stop: Tell me it's done\n\
                        ## Walk\n- The lamps come on\n## Questions\n- Too heavy?\n- Too loud?\n";

    #[test]
    fn results_say_what_was_done_and_where_the_notes_are() {
        let folder = tempfile::tempdir().unwrap();
        let store = Store::new(folder.path().to_path_buf());
        let name = store.add_plan("Town", PLAN, Local::now()).unwrap().name;
        let answer = |key: &str, verdict, text: &str| {
            store.answer_step("Town", &name, key, Some((verdict, text)), true).unwrap();
        };
        let note = |text: &str, step: &str| {
            let note = Note { text: text.into(), plan: name.clone(), step: step.into(), ..Note::default() };
            store.create("Town", &note, Local::now()).unwrap().id
        };
        answer("pull", Verdict::Done, "");
        answer("build", Verdict::Done, "");
        answer("look only at the rain", Verdict::Wrong, "It rains inside");
        let inside = note("It rains inside", "look only at the rain");
        let dog = note("The dog is gone", "build");
        store.create("Town", &Note { text: "Another day".into(), ..Note::default() }, Local::now()).unwrap();

        let results = store.results("Town", None).unwrap();
        for words in [
            "\"Rain\" for 0.4.12 went so far",
            "Build: all done (2 steps).",
            "- Wrong: Look only at the rain\n  \"It rains inside\"\n",
            "- Not yet: Tell me it's done\n",
            "Walk: not yet (1 step).",
            "Also noted on the way:\n- \"The dog is gone\"\n",
            "I've stopped at \"Tell me it's done.\" Tell me when I can go on.",
            START_WITH,
        ] {
            assert!(results.text.contains(words), "{words}\n\n{}", results.text);
        }
        assert!(results.text.contains(&page_of(&folder.path().join("Town").join(&inside))));
        assert!(!results.text.contains("Another day"));
        assert_eq!(results.notes.len(), 2);
        assert!(results.notes.contains(&inside) && results.notes.contains(&dog));

        store.told_results("Town", &name, &results.notes).unwrap();
        answer("tell me it's done", Verdict::Done, "");
        answer("the lamps come on", Verdict::Done, "");
        answer("too heavy?", Verdict::Done, "No,\nbut dark");
        answer("too loud?", Verdict::Skipped, "");
        let results = store.results("Town", Some(&name)).unwrap();
        for words in [
            "\"Rain\" for 0.4.12 went, from Dogear",
            "- Wrong (I told you before): Look only",
            "- Too heavy?\n  My answer: No,\n  but dark\n- Skipped: Too loud?",
        ] {
            assert!(results.text.contains(words), "{words}\n\n{}", results.text);
        }
        assert!(
            !results.text.contains("The dog") && !results.text.contains("I've stopped") && results.notes.is_empty()
        );
    }

    #[test]
    fn a_note_a_step_checks_is_named_when_its_still_wrong() {
        let folder = tempfile::tempdir().unwrap();
        let store = Store::new(folder.path().to_path_buf());
        let id = store.create("Town", &Note { text: "Bench".into(), ..Note::default() }, Local::now()).unwrap().id;
        store.change("Town", &id, |note| (note.status, note.fix) = (Status::Check, "Moved".into())).unwrap();
        let name = store.add_plan("Town", &format!("- The bench [note: {id}]"), Local::now()).unwrap().name;
        store.answer_step("Town", &name, "the bench", Some((Verdict::Wrong, "Still there")), true).unwrap();
        let results = store.results("Town", Some(&name)).unwrap();
        assert!(
            results.text.contains(&format!("\"Still there\"\n  {}", page_of(&folder.path().join("Town").join(&id))))
        );
        assert!(results.notes.is_empty(), "it's with the agent already");
    }

    #[test]
    fn a_command_you_ran_is_there_with_what_it_printed() {
        let folder = tempfile::tempdir().unwrap();
        let store = Store::new(folder.path().to_path_buf());
        let plan = "- Pull and build\n  Run: git pull\n  Run: npm run build\n## Walk\n- Look";
        let name = store.add_plan("Town", plan, Local::now()).unwrap().name;
        for (command, state, printed) in
            [("npm run build", State::Failed, "error: no\n"), ("git pull", State::Worked, "")]
        {
            let run = Run { step: "pull and build".into(), command: command.into(), ..Run::default() };
            let (run, mut file) = store.start_run("Town", &name, run).unwrap();
            file.write_all(printed.as_bytes()).unwrap();
            let lines = printed.lines().count();
            store.end_run("Town", &name, &Run { state, seconds: 3, lines, folder: "D:\\Town".into(), ..run }).unwrap();
        }
        let results = store.results("Town", Some(&name)).unwrap();
        let steps = "- Not yet: Pull and build\n  `git pull` worked, in 3 s.\n  It printed nothing.\n  \
                     `npm run build` failed after 3 s, in D:\\Town.\n  It printed:\n    error: no\n";
        assert!(results.text.contains(steps), "{}", results.text);
        assert!(results.text.contains("Walk: not yet"));
        store.answer_step("Town", &name, "pull and build", Some((Verdict::Done, "")), true).unwrap();
        assert!(
            store.results("Town", Some(&name)).unwrap().text.contains("- Done: Pull and build\n  `git pull` worked")
        );
    }

    #[test]
    fn there_are_no_results_without_a_plan() {
        let folder = tempfile::tempdir().unwrap();
        let store = Store::new(folder.path().to_path_buf());
        assert_eq!(store.results("Town", None).unwrap_err().to_string(), "There's no test plan for Town.");
    }
}
