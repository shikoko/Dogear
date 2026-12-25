//! The pictures and videos of a fix that Claude puts in a note's folder. Their names start
//! with "fix", and Claude wrote them, so they're never trusted to stay in the folder.

use std::fs;
use std::hash::{DefaultHasher, Hash, Hasher};
use std::path::{Component, Path, PathBuf};

/// How the names of your pictures and videos of a fix that didn't do it start.
pub const STILL_WRONG: &str = "still-wrong-";

/// Changes while one of them is being written, too: that doesn't change the folder's time.
pub fn stamp_of(folder: &Path) -> u32 {
    let mut files: Vec<_> = fs::read_dir(folder)
        .into_iter()
        .flatten()
        .flatten()
        .filter(|file| file.file_name().to_string_lossy().starts_with("fix"))
        .map(|file| {
            // Asked of the file itself: the folder's list can be behind.
            let about = fs::metadata(file.path()).ok();
            (file.file_name(), about.map(|about| (about.len(), about.modified().ok())))
        })
        .collect();
    files.sort();
    let mut hasher = DefaultHasher::new();
    files.hash(&mut hasher);
    hasher.finish() as u32
}

/// Gives the picture or video of a fix that didn't do it a name of its own, as the next one is saved
/// under the same name. Only for a file in the note's folder: Claude wrote the name.
pub fn set_aside(folder: &Path, picture: &str, number: usize) -> String {
    let name = Path::new(picture);
    if !is_here(folder, picture) {
        return String::new();
    }
    // Never the picture you took, say.
    if !picture.starts_with("fix") {
        return picture.to_string();
    }
    let ending = name.extension().and_then(|ending| ending.to_str()).unwrap_or("png");
    let kept = format!("fix-{number}.{ending}");
    fs::rename(folder.join(name), folder.join(&kept)).map_or_else(|_| picture.to_string(), |()| kept)
}

/// It names a file that's in the note's folder, and nothing outside it.
pub fn is_here(folder: &Path, name: &str) -> bool {
    Path::new(name).file_name() == Some(Path::new(name).as_os_str()) && folder.join(name).is_file()
}

/// The file with this name, if it's in the note's folder or in a folder in there. The names are read from the note's file,
/// which anything can write.
pub fn inside(folder: &Path, name: &str) -> Option<PathBuf> {
    let plain = Path::new(name).components().all(|part| matches!(part, Component::Normal(_)));
    let path = fs::canonicalize(folder.join(name)).ok().filter(|path| plain && path.is_file())?;
    path.starts_with(fs::canonicalize(folder).ok()?).then_some(path)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_video_thats_still_being_written_is_noticed() {
        let folder = tempfile::tempdir().unwrap();
        let none = stamp_of(folder.path());
        fs::write(folder.path().join("picture.png"), "yours").unwrap();
        assert_eq!(none, stamp_of(folder.path()));
        fs::write(folder.path().join("fix.mp4"), "half").unwrap();
        let half = stamp_of(folder.path());
        assert_ne!(none, half);
        assert_eq!(half, stamp_of(folder.path()));
        let mut file = fs::OpenOptions::new().append(true).open(folder.path().join("fix.mp4")).unwrap();
        std::io::Write::write_all(&mut file, b" and the rest").unwrap();
        assert_ne!(half, stamp_of(folder.path()));
    }

    #[test]
    fn only_a_picture_of_a_fix_is_set_aside() {
        let folder = tempfile::tempdir().unwrap();
        fs::write(folder.path().join("picture.png"), "yours").unwrap();
        assert_eq!(set_aside(folder.path(), "picture.png", 1), "picture.png");
        assert_eq!(set_aside(folder.path(), "../fix.png", 1), "");
        assert_eq!(set_aside(folder.path(), "fix.png", 1), "");
    }
}
