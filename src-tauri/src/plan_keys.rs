//! What each step of a test plan is called where its answer is kept, and what it can have been called before the agent wrote
//! it in another way.

use std::collections::HashSet;

use crate::plan::{Plan, Step};

impl Step {
    /// It's the one with this key, now or before.
    pub(crate) fn is(&self, key: &str) -> bool {
        self.key == key || self.was.iter().any(|was| was == key)
    }

    /// The same step in another version of the plan.
    pub(crate) fn is_same(&self, other: &Self) -> bool {
        self.keys().any(|key| other.keys().any(|it| it == key))
    }

    fn keys(&self) -> impl Iterator<Item = &String> {
        [&self.key].into_iter().chain(&self.was).chain(&self.whole)
    }

    /// What `[id: …]` has to say for its words to change.
    pub(crate) fn id_to_keep(&self) -> &str {
        self.whole.first().unwrap_or(&self.key)
    }
}

/// Words as they're compared.
pub(crate) fn normal(words: &str) -> String {
    words.split_whitespace().collect::<Vec<_>>().join(" ").to_lowercase()
}

/// What a step goes by if the agent didn't give it an id.
pub(crate) fn by_words(step: &Step) -> String {
    let words = normal(&step.text);
    if words.is_empty() { step.in_words(" ") } else { words }
}

/// Gives every step its key: its id, or else its words. No two have the same.
pub(crate) fn give(plan: &mut Plan) {
    let mut steps: Vec<&mut Step> = plan.sections.iter_mut().flat_map(|section| &mut section.steps).collect();
    let mut taken = HashSet::new();
    let words: Vec<String> = steps.iter().map(|step| free(&mut taken, &one_of(step, &by_words(step)))).collect();
    // An id is the agent's own choice, so it comes before words that happen to be the same.
    taken.clear();
    for step in steps.iter_mut().filter(|step| !step.id.is_empty()) {
        step.key = free(&mut taken, &one_of(step, &normal(&step.id)));
    }
    for (step, words) in steps.iter_mut().zip(&words).filter(|(step, _)| step.id.is_empty()) {
        step.key = free(&mut taken, words);
    }
    for (step, words) in steps.into_iter().zip(words) {
        // An id can be a step's old command, and capitals count in those.
        let mut names = vec![normal(&step.id), step.id.clone(), by_words(step)];
        names.retain(|name| !name.is_empty());
        names.dedup();
        let own = Some(&step.id).filter(|id| !id.is_empty()).map(|id| one_of(step, id));
        step.was = own.into_iter().chain([words]).collect();
        if step.of > 1 {
            step.whole = names;
        } else if !step.note.is_empty() {
            // It checked this one and others.
            step.was.extend(names.iter().map(|name| with_note(name, &step.note)));
        }
        step.was.retain(|key| !taken.contains(key));
    }
}

/// A step that checks several notes is one for each.
fn one_of(step: &Step, name: &str) -> String {
    if step.of > 1 { with_note(name, &step.note) } else { name.to_string() }
}

fn with_note(name: &str, note: &str) -> String {
    format!("{name} [{note}]")
}

fn free(taken: &mut HashSet<String>, name: &str) -> String {
    let mut key = name.to_string();
    let mut times = 1;
    while !taken.insert(key.clone()) {
        times += 1;
        key = format!("{name} ({times})");
    }
    key
}

#[cfg(test)]
mod tests {
    use crate::plan::read;

    fn keys(text: &str) -> Vec<String> {
        read(text).steps().map(|step| step.key.clone()).collect()
    }

    #[test]
    fn a_step_goes_by_its_id_and_its_words_can_change() {
        let plan = read("- The lamps come on: `weather rain` [again: brighter] [id: The  Lamps]\n  See: Light\n- Look");
        let step = plan.steps().next().unwrap();
        assert_eq!((step.key.as_str(), step.text.as_str()), ("the lamps", "The lamps come on"));
        assert_eq!((step.again.as_str(), step.commands.len()), ("brighter", 1));
        assert_eq!(step.was, ["The Lamps", "the lamps come on"]);
        assert_eq!(keys("- They're brighter\n  See: Light [id: the lamps]\n- Look"), ["the lamps", "look"]);
    }

    #[test]
    fn an_id_can_be_the_steps_old_words() {
        for words in ["the lamps come on", "Press [E] to talk", "Commit it as `rain/4`."] {
            let old = keys(&format!("- {words}")).remove(0);
            assert_eq!(keys(&format!("- Something else: `go 1` [id: {old}]")), [old]);
        }
    }

    #[test]
    fn what_looks_like_an_id_in_a_command_is_left_there() {
        let plan = read("- Give it: `give [id: 5]`\n- Look [id: ]\n- Find [ID: 7");
        let steps: Vec<_> = plan.steps().map(|step| (step.key.as_str(), step.id.as_str())).collect();
        assert_eq!(steps, [("give it", ""), ("look", ""), ("find [id: 7", "")]);
        assert_eq!(plan.steps().next().unwrap().commands, ["give [id: 5]"]);
    }

    #[test]
    fn every_key_is_there_once() {
        assert_eq!(
            keys("- Look\n- Look [id: a]\n- Look\n- Walk [id: a]\n- Run [id: look]"),
            ["look (2)", "a", "look (3)", "a (2)", "look"]
        );
        assert_eq!(keys("- Look. Then tell me it's done [id: copy]"), ["copy", "copy (2)"]);
        let plan = read("- Walk [note: 1 a, 2 b] [id: Bakery]");
        let second = plan.steps().last().unwrap();
        assert_eq!((second.was.join("/").as_str(), second.id_to_keep()), ("Bakery [2 b]/walk [2 b]", "bakery"));
        assert_eq!(keys("- Walk [note: 1 a, 2 b] [id: walk by]"), ["walk by [1 a]", "walk by [2 b]"]);
    }
}
