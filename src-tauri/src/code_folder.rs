//! Where a project's code is on this PC. Commands run there. Only you can say where it is: an agent can't.

use std::path::{Path, PathBuf};

use crate::error::{Error, Result};
use crate::settings::Settings;
use crate::{target, told};

/// The folder, if commands can run in it.
pub fn check(folder: &str) -> Result<PathBuf> {
    let path = PathBuf::from(folder);
    // Windows' terminal can't be in one of these, and would use its own folder without saying so.
    if folder.starts_with("\\\\") || folder.starts_with("//") {
        return Err(Error::said("Commands can't run in a folder on the network. Choose one on this PC."));
    }
    if !path.is_absolute() || !path.is_dir() {
        return Err(Error::said(format!("{folder} isn't there any more. Choose the folder again.")));
    }
    Ok(path)
}

/// What a running app of this project says its folder is. Empty if none says it.
pub fn suggested(settings: &Settings, project: &str) -> String {
    let live = told::live_folder().map(|live| told::folders(&live)).unwrap_or_default();
    let of_project = |pid: u32| target::program(pid).is_some_and(|exe| settings.project(&exe) == Some(project));
    let said = live.into_iter().find(|(pid, _)| of_project(*pid)).map(|(_, folder)| top_of(&folder));
    said.filter(|folder| check(folder).is_ok()).unwrap_or_default()
}

/// The folder that git is in, as a game can be made in a folder inside it. In Windows' own way of writing it.
fn top_of(folder: &Path) -> String {
    let top = folder.ancestors().find(|folder| folder.join(".git").exists()).unwrap_or(folder);
    top.to_string_lossy().replace('/', "\\")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_command_only_runs_in_a_folder_thats_there() {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().to_string_lossy().to_string();
        assert_eq!(check(&path).unwrap(), folder.path());
        for wrong in [&format!("{path}\\gone"), "", "town", "\\\\server\\town", "//server/town"] {
            assert!(check(wrong).is_err(), "{wrong}");
        }
    }

    #[test]
    fn the_folder_with_git_in_it_is_the_one() {
        let folder = tempfile::tempdir().unwrap();
        let game = folder.path().join("Town").join("Game");
        std::fs::create_dir_all(&game).unwrap();
        assert_eq!(top_of(&game), game.to_string_lossy());
        std::fs::create_dir(folder.path().join("Town").join(".git")).unwrap();
        assert_eq!(top_of(&game), folder.path().join("Town").to_string_lossy());
    }
}
