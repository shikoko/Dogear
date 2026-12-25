//! What a step says about a commit that you make: the branch it goes on, what goes in and its message.

use crate::plan::{Plan, Step};
use crate::plan_check::Mistake;
use crate::plan_parts::What;

/// Words that can be around the branch's name.
const AROUND: [&str; 6] = ["on", "to", "a", "the", "new", "branch"];

/// "new feature/rain", "feature/rain (new)" and "on a new branch `feature/rain`" are that branch, and it's a new one.
/// None if that isn't all it says.
pub(crate) fn branch_in(words: &str) -> Option<(String, bool)> {
    let bare = |word: &str| word.trim_matches(['`', '"', '(', ')', ',', ':']).trim_end_matches('.').to_string();
    let words: Vec<_> = words.split_whitespace().map(bare).filter(|word| !word.is_empty()).collect();
    let around = |word: &String| AROUND.contains(&word.to_lowercase().as_str());
    let mut names = words.iter().filter(|word| !around(word));
    let name = names.next().filter(|_| names.next().is_none())?;
    Some((name.clone(), words.iter().any(|word| word.eq_ignore_ascii_case("new"))))
}

/// What goes in and the message, in a step that has no commit.
pub(crate) fn mistakes(plan: &Plan) -> Vec<Mistake> {
    let has = |step: &Step, what: What| step.parts.iter().any(|part| part.what == what);
    let lost = |step: &&Step| !has(step, What::Commit) && (has(step, What::Files) || has(step, What::Message));
    let words = "`Files:` and `Message:` are about a commit. Say on which branch, with `Commit:` in the same step.";
    plan.steps().filter(lost).map(|step| Mistake { line: step.lines.start + 1, words: words.into() }).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::plan::read;

    #[test]
    fn a_branch_is_found_however_its_said() {
        for (words, name, new) in [
            ("feature/rain", "feature/rain", false),
            ("new feature/rain", "feature/rain", true),
            ("`feature/rain` (new)", "feature/rain", true),
            ("on a new branch: feature/rain.", "feature/rain", true),
            ("on the branch develop", "develop", false),
        ] {
            assert_eq!(branch_in(words), Some((name.to_string(), new)), "{words}");
        }
        for words in ["", "new", "a branch", "whatever you like", "feature/rain and push"] {
            assert_eq!(branch_in(words), None, "{words}");
        }
    }

    #[test]
    fn a_commit_says_where_what_and_with_which_words() {
        let plan = read(
            "- Commit the town\n  Commit: new feature/rain\n  Files: everything, the deleted files too\n  \
             Message: Fill the `puddles`\n    in the square\n- Look\n  Commit: wherever you like",
        );
        let steps: Vec<_> = plan.steps().collect();
        let part = |at: usize| (&steps[0].parts[at].text[..], steps[0].parts[at].commands.join("/"));
        assert!(steps[0].parts[0].is_new && steps[0].commands.is_empty());
        assert_eq!(part(0), ("", "feature/rain".into()));
        assert_eq!(part(1), ("everything, the deleted files too", String::new()));
        assert_eq!(part(2), ("", "Fill the `puddles` in the square".into()));
        // What can't be read is still shown.
        assert_eq!((steps[1].parts[0].what, &steps[1].parts[0].text[..]), (What::Commit, "wherever you like"));
        assert!(mistakes(&plan).is_empty());
        assert_eq!(
            mistakes(&read("- Look\n- Write it\n  Message: Rain")).iter().map(|it| it.line).collect::<Vec<_>>(),
            [2]
        );
    }
}
