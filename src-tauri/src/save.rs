//! Adds the picture and the clip to a note whose words are already saved. Each part is added
//! as soon as it's there, and a part that fails doesn't take the others with it.

use std::fs;
use std::path::Path;
use std::time::Duration;

use fast_image_resize::Resizer;

use crate::capture::{Still, small_jpeg};
use crate::clip;
use crate::error::Result;
use crate::ring::ClipFrame;
use crate::store::{Listed, Store};

/// What was kept when the shortcut was pressed.
#[derive(Default)]
pub struct Kept {
    pub still: Option<Still>,
    pub frames: Vec<ClipFrame>,
    pub length: Duration,
}

/// Saves everything there is, and writes what went wrong into the note.
pub fn finish(store: &Store, made: &Listed, kept: &Kept) -> Result<()> {
    let mut problems = Vec::new();
    if let Some(still) = &kept.still {
        match picture(&made.folder, still) {
            Ok(name) => drop(store.change(&made.project, &made.id, |note| note.picture = name)?),
            Err(problem) => problems.push(problem.to_string()),
        }
        // Without it, the list shows the full-size picture.
        if let Ok(name) = thumbnail(&made.folder, still) {
            store.change(&made.project, &made.id, |note| note.thumbnail = name)?;
        }
    }
    if !kept.frames.is_empty() {
        match clip::write(&kept.frames, kept.length, &made.folder.join("clip.mp4")) {
            Ok(()) => drop(store.change(&made.project, &made.id, |note| note.clip = "clip.mp4".into())?),
            Err(problem) => {
                // Half a video doesn't play.
                let _ = fs::remove_file(made.folder.join("clip.mp4"));
                problems.push(problem.to_string());
            }
        }
        match pictures(&made.folder, kept) {
            Ok(names) => drop(store.change(&made.project, &made.id, |note| note.frames = names)?),
            Err(problem) => problems.push(problem.to_string()),
        }
    }
    if !problems.is_empty() {
        store.change(&made.project, &made.id, |note| {
            let before = std::mem::take(&mut note.problem);
            note.problem =
                Some(before).filter(|p| !p.is_empty()).into_iter().chain(problems).collect::<Vec<_>>().join(" ");
        })?;
    }
    Ok(())
}

fn picture(folder: &Path, still: &Still) -> Result<String> {
    let name = "picture.png";
    image::save_buffer(folder.join(name), &still.rgba, still.width, still.height, image::ColorType::Rgba8)?;
    Ok(name.into())
}

fn thumbnail(folder: &Path, still: &Still) -> Result<String> {
    let name = "thumbnail.jpg";
    fs::write(folder.join(name), small_jpeg(&mut Resizer::new(), &still.rgba, still.width, still.height)?)?;
    Ok(name.into())
}

/// Pictures from the clip, named by how long before the shortcut they were showing.
fn pictures(folder: &Path, kept: &Kept) -> Result<Vec<String>> {
    fs::create_dir_all(folder.join("frames"))?;
    let mut names = Vec::new();
    for (index, (before, jpeg)) in clip::pictures(&kept.frames, kept.length).iter().enumerate() {
        let name = format!("frames/{:02}-{:.1}s-before.jpg", index + 1, before.as_secs_f64());
        fs::write(folder.join(&name), jpeg)?;
        names.push(name);
    }
    Ok(names)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::note::Note;
    use chrono::Local;

    fn made(folder: &Path, problem: &str) -> (Store, Listed) {
        let store = Store::new(folder.to_path_buf());
        let note = Note { text: "The door is stuck".into(), problem: problem.into(), ..Note::default() };
        let made = store.create("Feast", &note, Local::now()).unwrap();
        (store, made)
    }

    #[test]
    fn a_note_gets_its_picture_and_clip() {
        let folder = tempfile::tempdir().unwrap();
        let (store, made) = made(folder.path(), "");
        let rgba = [90u8, 120, 30, 255].repeat(320 * 200);
        let jpeg = small_jpeg(&mut Resizer::new(), &rgba, 320, 200).unwrap();
        let frame = |ms| ClipFrame { offset: Duration::from_millis(ms), jpeg: jpeg.clone() };
        let kept = Kept {
            still: Some(Still { width: 320, height: 200, rgba }),
            frames: (0..20).map(|n| frame(n * 100)).collect(),
            length: Duration::from_secs(2),
        };
        finish(&store, &made, &kept).unwrap();

        let note = store.list().remove(0).note;
        assert_eq!(note.text, "The door is stuck");
        assert_eq!(image::open(made.folder.join(&note.picture)).unwrap().width(), 320);
        assert!(made.folder.join(&note.thumbnail).is_file() && !note.thumbnail.is_empty());
        assert_eq!((note.frames.len(), note.frames[0].as_str()), (8, "frames/01-2.0s-before.jpg"));
        assert!(note.frames.iter().all(|name| made.folder.join(name).is_file()));
        // A computer without Windows' video encoder still gets all the rest, and is told why.
        assert_eq!(made.folder.join("clip.mp4").is_file(), !note.clip.is_empty());
        assert_ne!(note.clip.is_empty(), note.problem.is_empty(), "{}", note.problem);
    }

    #[test]
    fn a_picture_that_fails_leaves_the_words_and_says_why() {
        let folder = tempfile::tempdir().unwrap();
        let (store, made) = made(folder.path(), "Recording was paused.");
        fs::create_dir(made.folder.join("picture.png")).unwrap();
        let still = Still { width: 1, height: 1, rgba: vec![0, 0, 0, 255] };
        finish(&store, &made, &Kept { still: Some(still), ..Kept::default() }).unwrap();
        let note = store.list().remove(0).note;
        assert_eq!((note.text.as_str(), note.picture.as_str()), ("The door is stuck", ""));
        assert!(note.problem.starts_with("Recording was paused. A picture"), "{}", note.problem);
    }
}
