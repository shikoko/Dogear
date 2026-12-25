//! The apps that are running and tell Dogear about themselves (told.rs): which version they are, so that the notebook can
//! say that a fix isn't in the version you're running yet, and whether they can take you to where a note was made.

use std::path::Path;

use serde::Serialize;

use crate::note::version_of;
use crate::settings::Settings;
use crate::{target, told};

/// One app that's running. A project can have several.
#[derive(Clone, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Running {
    pub project: String,
    /// In the app's own words. Empty if it doesn't say.
    pub version: String,
    /// It can take you to where a note was made (there.rs).
    pub takes_you_there: bool,
}

pub fn now(settings: &Settings) -> Vec<Running> {
    let live = told::live_folder().map(|live| said_in(&live, settings, target::program)).unwrap_or_default();
    let mut all: Vec<Running> = live.into_iter().map(|(_, running)| running).collect();
    // The folder gives them in any order.
    all.sort();
    all.dedup();
    all
}

/// The ones on the list, by their process ids.
pub fn said_in(live: &Path, settings: &Settings, program: impl Fn(u32) -> Option<String>) -> Vec<(u32, Running)> {
    let running = |(pid, said): (u32, serde_json::Map<String, serde_json::Value>)| {
        let project = settings.project(&program(pid)?)?.to_string();
        let takes_you_there = said.get(told::CAN_TAKE_YOU).and_then(serde_json::Value::as_bool).unwrap_or(false);
        Some((pid, Running { project, version: version_of(&said), takes_you_there }))
    };
    told::all(live).into_iter().filter_map(running).collect()
}

#[cfg(test)]
mod tests {
    use std::fs;

    use super::*;
    use crate::settings::AppRule;

    #[test]
    fn only_apps_on_the_list_count() {
        let live = tempfile::tempdir().unwrap();
        let says = [(1, r#""version": "1.4""#), (2, r#""takesYouThere": true"#), (3, r#""version": "9""#), (4, "")];
        for (pid, said) in says {
            fs::write(live.path().join(format!("{pid}.json")), format!("{{ {said} }}")).unwrap();
        }
        let app = AppRule { exe: "Lantern.exe".into(), project: "Lantern".into() };
        let settings = Settings { apps: vec![app], ..Settings::default() };
        let program = |pid| (pid != 3).then(|| "lantern.exe".to_string()).or(Some("other.exe".into()));
        let running = |version: &str, takes_you_there| Running {
            project: "Lantern".into(),
            version: version.into(),
            takes_you_there,
        };
        let mut all = said_in(live.path(), &settings, program);
        all.sort();
        assert_eq!(all, [(1, running("1.4", false)), (2, running("", true)), (4, running("", false))]);
    }
}
