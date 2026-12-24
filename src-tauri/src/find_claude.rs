//! Where Claude Code is on this PC. It's a program of its own, or the copy that the Claude app keeps
//! for its Code tab, which nothing else on the PC knows about. Both read the same settings.

use std::env;
use std::ffi::OsStr;
use std::path::{Path, PathBuf};

use crate::store::folders;

pub fn find_claude() -> Option<PathBuf> {
    let folder = |name: &str| env::var_os(name).map(PathBuf::from).filter(|folder| folder.is_absolute());
    let places = Places { home: env::home_dir(), roaming: folder("APPDATA"), local: folder("LOCALAPPDATA") };
    places.of_its_own(&env::var_os("PATH").unwrap_or_default()).or_else(|| places.in_the_app())
}

/// The user's folders.
#[derive(Default)]
struct Places {
    home: Option<PathBuf>,
    roaming: Option<PathBuf>,
    local: Option<PathBuf>,
}

impl Places {
    /// On the PATH, or where its installers put it: a PATH from before it was installed doesn't have it.
    fn of_its_own(&self, path: &OsStr) -> Option<PathBuf> {
        env::split_paths(path)
            .chain(self.home.iter().map(|home| home.join(".local").join("bin")))
            .chain(self.roaming.iter().map(|roaming| roaming.join("npm")))
            .filter(|folder| folder.is_absolute())
            .flat_map(|folder| ["claude.exe", "claude.cmd"].map(|name| folder.join(name)))
            .find(|program| program.is_file())
    }

    /// The newest that the Claude app downloaded. The app has changed where it keeps them:
    /// `Claude\claude-code\2.1.358\claude.exe`, or `Claude-Data\claude_abc\claude-code\2.1.358\0f1e2d\claude.exe`.
    /// Windows can also give an app a folder of its own to keep them in.
    fn in_the_app(&self) -> Option<PathBuf> {
        let packages = self.local.iter().flat_map(|local| named_claude(&local.join("Packages")));
        let kept = packages.flat_map(|package| ["Roaming", "Local"].map(|name| package.join("LocalCache").join(name)));
        let data = self.roaming.iter().chain(&self.local).cloned().chain(kept);
        data.flat_map(|data| named_claude(&data))
            .flat_map(|app| named_claude(&app).into_iter().chain([app]))
            .flat_map(|app| folders(&app.join("claude-code")))
            .flat_map(|(version, folder)| {
                let inside = folders(&folder).into_iter().map(|(_, inside)| inside);
                let programs: Vec<_> = inside.chain([folder]).map(|folder| folder.join("claude.exe")).collect();
                programs.into_iter().map(move |program| (numbers(&version), program))
            })
            .filter(|(_, program)| program.is_file())
            .max()
            .map(|(_, program)| program)
    }
}

/// The folders in this one that are the Claude app's, by their names.
fn named_claude(parent: &Path) -> Vec<PathBuf> {
    let is_claudes = |name: &str| name.to_lowercase().starts_with("claude");
    folders(parent).into_iter().filter(|(name, _)| is_claudes(name)).map(|(_, folder)| folder).collect()
}

/// So that 2.1.100 is newer than 2.1.99.
fn numbers(version: &str) -> Vec<u32> {
    version.split(['.', '-']).map_while(|part| part.parse().ok()).collect()
}

#[cfg(test)]
mod tests {
    use std::fs;

    use super::*;

    fn put(program: PathBuf) -> PathBuf {
        fs::create_dir_all(program.parent().unwrap()).unwrap();
        fs::write(&program, "").unwrap();
        program
    }

    fn places(folder: &Path) -> Places {
        let place = |name: &str| Some(folder.join(name));
        Places { home: place("home"), roaming: place("Roaming"), local: place("Local") }
    }

    #[test]
    fn it_is_found_where_its_installers_put_it() {
        let folder = tempfile::tempdir().unwrap();
        let places = places(folder.path());
        let find = || places.of_its_own(OsStr::new("relative"));
        assert_eq!(find(), None);
        for place in ["Roaming/npm/claude.cmd", "home/.local/bin/claude.exe"] {
            let program = put(folder.path().join(place));
            assert_eq!(find().map(|found| found.components().eq(program.components())), Some(true));
        }
    }

    #[test]
    fn the_newest_copy_of_the_claude_app_is_found_wherever_the_app_keeps_it() {
        let folder = tempfile::tempdir().unwrap();
        let places = places(folder.path());
        assert_eq!(places.in_the_app(), None);
        fs::create_dir_all(folder.path().join("Roaming/Claude/claude-code/3.0.0")).unwrap();
        for place in [
            "Roaming/Claude/claude-code/2.1.99/claude.exe",
            "Local/Packages/Claude_abc/LocalCache/Roaming/Claude/claude-code/2.1.100/claude.exe",
            "Local/Claude-Data/claude_abc/claude-code/2.1.101/0f1e2d/claude.exe",
        ] {
            let program = put(folder.path().join(place));
            assert_eq!(places.in_the_app().map(|found| found.components().eq(program.components())), Some(true));
        }
        put(folder.path().join("Local/Other/claude-code/9.0.0/claude.exe"));
        assert!(places.in_the_app().is_some_and(|found| found.to_string_lossy().contains("2.1.101")));
    }
}
