//! Ending a test plan yourself, also with steps left. It goes under the finished ones, and nothing in it is lost. Only you
//! can do that: an AI hears of it in the results.

use std::collections::BTreeMap;

use crate::error::Result;
use crate::plan::Plan;
use crate::plans::ListedPlan;
use crate::store::Store;

/// The steps there were when you ended the plan, by their keys, each with why it had to be tested again then.
pub(crate) type Ended = BTreeMap<String, String>;

fn as_it_is(plan: &Plan) -> Ended {
    plan.steps().map(|step| (step.key.clone(), step.again.clone())).collect()
}

/// It's still over: your agent hasn't added a step since, or written why one has to be tested again. A fix for a note in
/// it doesn't bring it back, as that's under Check this.
pub(crate) fn is_over(ended: &Ended, plan: &ListedPlan) -> bool {
    let known = |key: &String, again: &String| ended.get(key) == Some(again);
    let mut left = plan.steps().filter(|step| !plan.answers.contains_key(&step.key));
    left.all(|step| [&step.key].into_iter().chain(&step.was).any(|key| known(key, &step.again)))
}

impl Store {
    /// Ends a plan, or goes on with it.
    pub fn end_plan(&self, project: &str, name: &str, end: bool) -> Result<()> {
        let plan = self.plan(project, name)?;
        self.change_answers(&plan, |answers| {
            answers.ended = end.then(|| as_it_is(&plan.plan));
            // The end has how it went.
            let on = if end { String::new() } else { answers.on.clone() };
            answers.go_to(on);
        })
    }
}

#[cfg(test)]
#[path = "plan_end_tests.rs"]
mod tests;
