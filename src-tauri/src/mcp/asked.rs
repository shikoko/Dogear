//! When each AI last used Dogear. The settings show it, because it's the only proof that
//! connecting worked.

use std::path::Path;

use chrono::Local;
use serde::{Deserialize, Serialize};

use crate::store::write_whole;

const FILE: &str = ".asked.json";
const KEEP: usize = 10;

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Asked {
    /// What the AI's program calls itself, like "claude-code", and its name for people.
    pub by: String,
    pub name: String,
    /// With the time zone.
    pub at: String,
}

impl Asked {
    pub fn now(by: &str, name: &str) -> Self {
        let plain = |text: &str| text.chars().filter(|c| !c.is_control()).take(60).collect::<String>();
        Self { by: plain(by), name: plain(name), at: Local::now().to_rfc3339() }
    }

    /// The AI gets its answer whether this works or not.
    pub fn save(self, root: &Path) {
        let mut all = Self::all(root);
        all.retain(|asked| asked.by != self.by);
        all.insert(0, self);
        all.truncate(KEEP);
        if let Ok(written) = serde_json::to_vec(&all) {
            let _ = write_whole(&root.join(FILE), &written);
        }
    }

    /// The last time for each, the newest first.
    pub fn all(root: &Path) -> Vec<Self> {
        std::fs::read(root.join(FILE)).ok().and_then(|file| serde_json::from_slice(&file).ok()).unwrap_or_default()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn each_ai_has_its_last_time() {
        let folder = tempfile::tempdir().unwrap();
        assert!(Asked::all(folder.path()).is_empty());
        for by in ["claude-code", "other", "claude-code"] {
            Asked::now(by, "A name\n").save(folder.path());
        }
        let all = Asked::all(folder.path());
        assert_eq!(all.iter().map(|asked| asked.by.as_str()).collect::<Vec<_>>(), ["claude-code", "other"]);
        assert_eq!(all[0].name, "A name");
    }
}
