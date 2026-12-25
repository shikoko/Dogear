//! Which test plan comes first. An agent can split a round of testing into several plans, and says in each title which
//! part it is.

use std::collections::HashSet;
use std::time::Duration;

use serde::Serialize;

use crate::plan::{Plan, Step};
use crate::plans::ListedPlan;
use crate::store::Store;

/// A note made this long after you last did something with a plan isn't about it.
const RECENT: Duration = Duration::from_secs(12 * 60 * 60);

/// Which part of a round a plan is, and of how many if it says so.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
pub struct Part {
    pub(crate) number: u32,
    of: Option<u32>,
}

/// "Rain, part 2 of 5", "Rain (2/5)" and "2. Rain" are all the second one.
pub(crate) fn part_in(words: &str) -> Option<Part> {
    let lower = words.trim().to_lowercase().replace('/', " of ");
    let split: Vec<_> = lower.split(|it: char| !it.is_alphanumeric()).filter(|word| !word.is_empty()).collect();
    let number = |at: usize| split.get(at)?.parse().ok().filter(|number| (1..100).contains(number));
    let of = |at: usize| {
        let (first, last) = (number(at)?, number(at + 2)?);
        (split[at + 1] == "of" && first <= last).then_some(Part { number: first, of: Some(last) })
    };
    let named = || {
        let at = split.iter().position(|word| *word == "part")? + 1;
        number(at).map(|number| Part { number, of: None })
    };
    let leading = || {
        let digits = lower.len() - lower.trim_start_matches(|it: char| it.is_ascii_digit()).len();
        let marked = lower[digits..].starts_with([')', ':', '-']) || lower[digits..].starts_with(". ");
        number(0).filter(|_| digits > 0 && marked).map(|number| Part { number, of: None })
    };
    (0..split.len()).find_map(of).or_else(named).or_else(leading)
}

/// Which part it says it is.
pub(crate) fn part_of(plan: &Plan) -> Option<Part> {
    part_in(&plan.title).or_else(|| part_in(&plan.branch))
}

/// Puts the parts of a round together, in their order. Any other plan is a round of its own. `plans` are the newest first,
/// and so are the rounds.
fn rounds(plans: Vec<ListedPlan>) -> Vec<Vec<ListedPlan>> {
    let mut rounds: Vec<Vec<ListedPlan>> = Vec::new();
    let missing = |round: &[ListedPlan], plan: &ListedPlan| {
        round.iter().all(|other| {
            let parts = other.part.zip(plan.part);
            other.project == plan.project && parts.is_some_and(|(it, new)| it.of == new.of && it.number != new.number)
        })
    };
    for plan in plans {
        match rounds.iter_mut().find(|round| missing(round, &plan)) {
            Some(round) => round.push(plan),
            None => rounds.push(vec![plan]),
        }
    }
    for round in &mut rounds {
        round.sort_by_key(|plan| plan.part.map(|part| part.number));
    }
    rounds
}

/// The part you were at, or the first that has something left.
fn next_in(round: &[ListedPlan]) -> Option<&ListedPlan> {
    let yours = round.iter().filter(|plan| plan.went.is_some()).max_by_key(|plan| plan.went);
    yours.into_iter().chain(round).find(|plan| plan.is_live())
}

impl Store {
    /// Every plan, in the order to list them: the newest round first, and its parts from the first to the last.
    pub fn plans_in_order(&self) -> Vec<ListedPlan> {
        rounds(self.plans()).into_iter().flatten().collect()
    }

    /// The plan to show for this project, or for the first of the others if it has none to test. It's from the round that
    /// you or your agent did something with last. If that one is finished, it's from the newest. An older one that you left
    /// doesn't come back by itself.
    pub fn live_plan(&self, project: Option<&str>) -> Option<ListedPlan> {
        let all = rounds(self.plans());
        let project_of = |round: &[ListedPlan]| round.first().map(|plan| plan.project.clone());
        let mut seen = HashSet::new();
        let mut projects: Vec<_> = all.iter().filter_map(|round| project_of(round)).collect();
        projects.retain(|project| seen.insert(project.clone()));
        projects.sort_by_key(|it| Some(it.as_str()) != project);
        projects.iter().find_map(|project| {
            let its: Vec<_> = all.iter().filter(|round| project_of(round).as_ref() == Some(project)).collect();
            // The last of the ones that are the same is the newest.
            let last = its.iter().rev().max_by_key(|round| round.iter().map(ListedPlan::used).max());
            last.into_iter().chain(its.first()).find_map(|round| next_in(round)).cloned()
        })
    }

    /// The plan a note made now in this project is probably about, and the step you're on.
    pub fn testing(&self, project: &str) -> Option<(ListedPlan, Step)> {
        let lately =
            |plan: &ListedPlan| plan.used().and_then(|used| used.elapsed().ok()).is_none_or(|ago| ago < RECENT);
        let plan = self.live_plan(Some(project)).filter(|plan| plan.project == project && lately(plan))?;
        let step = plan.step(&plan.on)?.clone();
        Some((plan, step))
    }
}

#[cfg(test)]
#[path = "plan_order_tests.rs"]
mod tests;
