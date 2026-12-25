//! What Dogear remembers of the cloud copy, in `cloud.json` beside the notes. What's secret isn't in it.

use std::fs;
use std::path::Path;

use chrono::{DateTime, Local};
use dogear_notes::store::write_whole;
use serde::{Deserialize, Serialize};

use crate::Result;
use crate::cloudflare::Made;
use crate::round::Standing;

const FILE: &str = "cloud.json";

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Kept {
    /// None until it's set up.
    pub made: Option<Made>,
    /// The folders of the projects you turned on.
    pub projects: Vec<String>,
    /// How it was when it was last reached.
    pub standing: Standing,
    pub copied: Option<DateTime<Local>>,
}

impl Kept {
    /// A file that can't be read is as if there were none: then nothing is copied until you set it up again.
    pub fn load(root: &Path) -> Self {
        let text = fs::read_to_string(root.join(FILE)).unwrap_or_default();
        serde_json::from_str(&text).unwrap_or_default()
    }

    pub fn save(&self, root: &Path) -> Result<()> {
        let path = root.join(FILE);
        if *self == Self::default() {
            return if path.exists() { Ok(fs::remove_file(path)?) } else { Ok(()) };
        }
        fs::create_dir_all(root)?;
        Ok(write_whole(&path, &serde_json::to_vec_pretty(self).map_err(dogear_notes::error::Error::from)?)?)
    }

    pub fn turn(&mut self, project: &str, on: bool) {
        self.projects.retain(|it| it != project);
        if on {
            self.projects.push(project.into());
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn it_comes_back_and_leaves_no_file_once_its_off() {
        let root = tempfile::tempdir().unwrap();
        let mut kept = Kept { copied: Some(Local::now()), ..Kept::load(root.path()) };
        kept.turn("Town", true);
        kept.turn("Town", true);
        kept.turn("Diary", true);
        kept.turn("Diary", false);
        assert_eq!(kept.projects, ["Town"]);
        kept.save(root.path()).unwrap();
        assert_eq!(Kept::load(root.path()), kept);
        fs::write(root.path().join(FILE), "{").unwrap();
        assert_eq!(Kept::load(root.path()), Kept::default());
        Kept::default().save(root.path()).unwrap();
        assert!(!root.path().join(FILE).exists());
        Kept::default().save(root.path()).unwrap();
    }
}
