//! Which version of each project's app is running now, if the app says so (told.rs). With it, the
//! notebook can tell you that a fix isn't in the version you're running yet.

use std::path::Path;

use serde::Serialize;

use crate::settings::Settings;
use crate::{target, told};

/// One app that's running. A project can have several.
#[derive(Clone, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize)]
pub struct Running {
    pub project: String,
    /// In the app's own words.
    pub version: String,
}

pub fn now(settings: &Settings) -> Vec<Running> {
    told::live_folder().map(|live| said_in(&live, settings, target::program)).unwrap_or_default()
}

fn said_in(live: &Path, settings: &Settings, program: impl Fn(u32) -> Option<String>) -> Vec<Running> {
    let mut all: Vec<Running> = told::versions(live)
        .into_iter()
        .filter_map(|(pid, version)| {
            let exe = program(pid)?;
            let app = settings.apps.iter().find(|app| app.exe.eq_ignore_ascii_case(&exe))?;
            Some(Running { project: app.project.clone(), version })
        })
        .collect();
    // The folder gives them in any order.
    all.sort();
    all.dedup();
    all
}

#[cfg(test)]
mod tests {
    use std::fs;

    use super::*;
    use crate::settings::AppRule;

    #[test]
    fn only_apps_on_the_list_count() {
        let live = tempfile::tempdir().unwrap();
        for (pid, version) in [(1, "1.4"), (2, "1.5"), (3, "9"), (4, "1.4")] {
            fs::write(live.path().join(format!("{pid}.json")), format!(r#"{{ "version": "{version}" }}"#)).unwrap();
        }
        let app = AppRule { exe: "Lantern.exe".into(), project: "Lantern".into() };
        let settings = Settings { apps: vec![app], ..Settings::default() };
        let program = |pid| (pid != 3).then(|| "lantern.exe".to_string()).or(Some("other.exe".into()));
        let running = |version: &str| Running { project: "Lantern".into(), version: version.into() };
        assert_eq!(said_in(live.path(), &settings, program), [running("1.4"), running("1.5")]);
    }
}
