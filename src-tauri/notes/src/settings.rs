//! What you've chosen, kept in `settings.json` beside the notes.

use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::error::{Error, Result};
use crate::store::{folder_name, folders, write_whole};

/// The shortest and the longest a clip can be, in seconds.
pub const SHORTEST: u64 = 3;
pub const LONGEST: u64 = 30;

/// An app Dogear may record, and the project its notes go to.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct AppRule {
    pub exe: String,
    pub project: String,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Settings {
    /// What opens the note box.
    pub shortcut: String,
    /// What opens it for a video, if you want a shortcut for that too. Then the other one is for an image. Empty if not.
    pub video_shortcut: String,
    /// What shows the step of the test plan you're on. Empty if you don't want one.
    pub plan_shortcut: String,
    pub seconds: u64,
    pub paused: bool,
    pub apps: Vec<AppRule>,
    /// What you call a project, by the name of its folder. The folder keeps its name, as an AI may have been told it.
    pub names: BTreeMap<String, String>,
    /// Where each project's code is on this PC, by the name of its folder here. A test plan's commands run there.
    pub folders: BTreeMap<String, String>,
    /// Names to listen for when you talk to the note box, which nobody else would know.
    pub spoken_names: Vec<String>,
    /// Look for new versions of Dogear by itself.
    pub auto_update: bool,
    /// Get betas too. Until you choose, a beta gets betas and a release doesn't.
    pub betas: Option<bool>,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            shortcut: "Alt+Q".into(),
            video_shortcut: String::new(),
            plan_shortcut: "Alt+A".into(),
            seconds: 10,
            paused: false,
            apps: Vec::new(),
            names: BTreeMap::new(),
            folders: BTreeMap::new(),
            spoken_names: Vec::new(),
            auto_update: true,
            betas: None,
        }
    }
}

impl Settings {
    pub fn project(&self, exe: &str) -> Option<&str> {
        self.apps.iter().find(|app| app.exe.eq_ignore_ascii_case(exe)).map(|app| app.project.as_str())
    }

    /// Adds an app, or moves one that's there to another project.
    pub fn add(&mut self, exe: &str, project: &str) -> Result<()> {
        if exe.trim().is_empty() || project.trim().is_empty() {
            return Err(Error::said("Give the project a name."));
        }
        let project = self.folder_of(project).unwrap_or_else(|| folder_name(project));
        self.apps.retain(|app| !app.exe.eq_ignore_ascii_case(exe));
        self.apps.push(AppRule { exe: exe.to_lowercase(), project });
        self.apps.sort_by(|a, b| (&a.project, &a.exe).cmp(&(&b.project, &b.exe)));
        Ok(())
    }

    pub fn remove(&mut self, exe: &str) {
        self.apps.retain(|app| !app.exe.eq_ignore_ascii_case(exe));
    }

    /// What to call a project.
    pub fn name_of<'a>(&'a self, folder: &'a str) -> &'a str {
        self.names.get(folder).map_or(folder, String::as_str)
    }

    /// The folder of the project you named like this, or that has an app and is called this.
    pub fn folder_of(&self, name: &str) -> Option<String> {
        let name = name.trim();
        let named = self.names.iter().find(|(_, given)| same(given, name)).map(|(folder, _)| folder);
        let known = || self.names.keys().chain(self.apps.iter().map(|app| &app.project)).find(|it| same(it, name));
        named.or_else(known).cloned()
    }

    /// Every project: the ones with an app on the list, and the ones with a folder in `root`.
    pub fn projects(&self, root: &Path) -> Vec<String> {
        // The ones with a dot are Dogear's own.
        let noted = folders(root).into_iter().map(|(name, _)| name).filter(|name| !name.starts_with('.'));
        let mut all: Vec<_> = noted.chain(self.apps.iter().map(|app| folder_name(&app.project))).collect();
        all.sort_unstable();
        all.dedup();
        all
    }

    /// Names a project. With no name, or its folder's, it's called what its folder is again.
    pub fn call(&mut self, folder: &str, name: &str, root: &Path) -> Result<()> {
        let name: String = name.split_whitespace().collect::<Vec<_>>().join(" ").chars().take(60).collect();
        let taken = |other: &String| other != folder && (same(other, &name) || same(self.name_of(other), &name));
        if self.projects(root).iter().any(taken) {
            return Err(Error::said(format!("There's another project called {name}.")));
        }
        self.names.remove(folder);
        if !name.is_empty() && name != folder {
            self.names.insert(folder.to_string(), name);
        }
        Ok(())
    }

    pub fn two_shortcuts(&self) -> bool {
        !self.video_shortcut.is_empty()
    }

    fn sensible(mut self) -> Self {
        self.seconds = self.seconds.clamp(SHORTEST, LONGEST);
        // From before there were test plans, when you could have chosen the same keys for something else.
        if [&self.shortcut, &self.video_shortcut].iter().any(|keys| keys.eq_ignore_ascii_case(&self.plan_shortcut)) {
            self.plan_shortcut.clear();
        }
        self
    }
}

/// The same name, whatever the capitals: Windows' folders are like that too.
fn same(one: &str, other: &str) -> bool {
    one.to_lowercase() == other.to_lowercase()
}

/// Where everything is kept: `Dogear` in your own folder, or `DOGEAR_HOME` for trying things.
pub fn home() -> PathBuf {
    std::env::var_os("DOGEAR_HOME")
        .map_or_else(|| std::env::home_dir().unwrap_or_default().join("Dogear"), PathBuf::from)
}

/// The settings, for another program than the app. A file that can't be read is left for the app to deal with.
pub fn look(root: &Path) -> Settings {
    let text = fs::read_to_string(root.join("settings.json")).unwrap_or_default();
    serde_json::from_str(text.trim_start_matches('\u{feff}')).unwrap_or_default()
}

/// The settings, and what was wrong if they couldn't be read. The unreadable file is set
/// aside rather than written over.
pub fn load(root: &Path) -> (Settings, Option<String>) {
    let path = root.join("settings.json");
    let Ok(text) = fs::read_to_string(&path) else { return (Settings::default(), None) };
    match serde_json::from_str::<Settings>(text.trim_start_matches('\u{feff}')) {
        Ok(settings) => (settings.sensible(), None),
        Err(problem) => {
            let _ = fs::rename(&path, root.join("settings-unreadable.json"));
            let words = format!(
                "Your settings couldn't be read ({problem}), so these are the defaults. The old file is settings-unreadable.json."
            );
            (Settings::default(), Some(words))
        }
    }
}

pub fn save(root: &Path, settings: &Settings) -> Result<()> {
    fs::create_dir_all(root)?;
    write_whole(&root.join("settings.json"), &serde_json::to_vec_pretty(settings)?)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_app_has_one_project() {
        let mut settings = Settings::default();
        settings.add("Tributary.exe", "Tributary").unwrap();
        settings.add("tributary.exe", "Git").unwrap();
        assert_eq!(settings.apps.len(), 1);
        assert_eq!(settings.project("TRIBUTARY.EXE"), Some("Git"));
        assert!(settings.add("a.exe", "  ").is_err());
    }

    #[test]
    fn a_project_has_the_name_you_give_it_and_keeps_its_folder() {
        let root = tempfile::tempdir().unwrap();
        for folder in ["Editor", "Garden", ".live"] {
            fs::create_dir(root.path().join(folder)).unwrap();
        }
        let mut settings = Settings::default();
        settings.add("editor.exe", "Editor").unwrap();
        settings.add("paint.exe", "Paint").unwrap();
        assert_eq!(settings.projects(root.path()), ["Editor", "Garden", "Paint"]);
        settings.call("Editor", "  Lantern   Town ", root.path()).unwrap();
        assert_eq!((settings.name_of("Editor"), settings.name_of("Paint")), ("Lantern Town", "Paint"));
        // The same game, packaged: by the project's name, or its folder's.
        settings.add("town.exe", "lantern town").unwrap();
        settings.add("town2.exe", "EDITOR").unwrap();
        assert_eq!((settings.project("town.exe"), settings.project("town2.exe")), (Some("Editor"), Some("Editor")));
        for (project, taken) in
            [("Editor", "paint"), ("Editor", "Garden"), ("Paint", "Lantern Town"), ("Paint", "editor")]
        {
            assert!(settings.call(project, taken, root.path()).is_err(), "{project} {taken}");
        }
        for none in ["", "Editor"] {
            settings.call("Editor", "Town", root.path()).unwrap();
            settings.call("Editor", none, root.path()).unwrap();
            assert!(settings.names.is_empty(), "{none}");
        }
    }

    #[test]
    fn settings_come_back_and_broken_ones_are_set_aside() {
        let folder = tempfile::tempdir().unwrap();
        let mut settings = Settings { seconds: 500, ..Settings::default() };
        settings.add("a.exe", "A").unwrap();
        save(folder.path(), &settings).unwrap();
        let (read, problem) = load(folder.path());
        assert_eq!((read.seconds, read.apps.len(), problem), (30, 1, None));
        // From before Dogear updated itself.
        fs::write(folder.path().join("settings.json"), r#"{"seconds": 5}"#).unwrap();
        let (older, problem) = load(folder.path());
        assert_eq!((older.seconds, older.auto_update, older.betas, problem), (5, true, None, None));
        assert!(!older.two_shortcuts() && older.plan_shortcut == "Alt+A");
        fs::write(folder.path().join("settings.json"), r#"{"shortcut": "Alt+A"}"#).unwrap();
        assert_eq!(load(folder.path()).0.plan_shortcut, "");
        fs::write(folder.path().join("settings.json"), "{").unwrap();
        assert!(load(folder.path()).1.is_some());
        assert!(folder.path().join("settings-unreadable.json").is_file());
    }
}
