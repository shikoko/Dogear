//! Adds the picture and the clip to a note whose words are already saved. Each part is added
//! as soon as it's there, and a part that fails doesn't take the others with it.

use std::fs;
use std::path::Path;
use std::time::Duration;

use fast_image_resize::Resizer;

use crate::capture::{Still, small_jpeg};
use crate::clip::{self, Moment};
use crate::error::Result;
use crate::marks::{self, Mark};
use crate::note::{Again, Note};
use crate::ring::ClipFrame;
use crate::store::{Listed, Store};

/// What was kept when the shortcut was pressed.
#[derive(Default)]
pub struct Kept {
    pub still: Option<Still>,
    pub frames: Vec<ClipFrame>,
    pub length: Duration,
    /// How much of that came after the shortcut.
    pub after: Duration,
    /// The end of the app's log.
    pub log: String,
}

/// The file with the end of the app's log.
pub const LOG: &str = "log.txt";

/// Saves what's there as soon as you've written the note: the log and the picture.
pub fn at_once(store: &Store, made: &Listed, kept: &Kept) -> Result<()> {
    let mut problems = Vec::new();
    if !kept.log.is_empty()
        && let Err(problem) = fs::write(made.folder.join(LOG), &kept.log)
    {
        problems.push(format!("The app's log couldn't be saved: {problem}"));
    }
    if let Some(still) = &kept.still {
        match picture(&made.folder, "picture.png", still) {
            Ok(name) => drop(store.change(&made.project, &made.id, |note| note.picture = name)?),
            Err(problem) => problems.push(problem.to_string()),
        }
        let marked = (!made.note.marks.is_empty()).then(|| marks::drawn_on(still, &made.note.marks));
        if let Some(marked) = &marked {
            match picture(&made.folder, "marked.png", marked) {
                Ok(name) => drop(store.change(&made.project, &made.id, |note| note.marked_picture = name)?),
                Err(problem) => problems.push(format!("Your drawing couldn't be saved. {problem}")),
            }
        }
        // Without it, the list shows the full-size picture.
        if let Ok(name) = thumbnail(&made.folder, marked.as_ref().unwrap_or(still)) {
            store.change(&made.project, &made.id, |note| note.thumbnail = name)?;
        }
    }
    write_down(store, made, problems)
}

/// Saves the clip, and the pictures from it. This can take a while.
pub fn clip(store: &Store, made: &Listed, kept: &Kept) -> Result<()> {
    if kept.frames.is_empty() {
        return Ok(());
    }
    let mut problems = Vec::new();
    match clip::write(&kept.frames, kept.length, &made.folder.join("clip.mp4")) {
        Ok(()) => drop(store.change(&made.project, &made.id, |note| {
            note.clip = "clip.mp4".into();
            note.clip_seconds_after = kept.after.as_secs_f64();
        })?),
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
    write_down(store, made, problems)
}

fn write_down(store: &Store, made: &Listed, problems: Vec<String>) -> Result<()> {
    if !problems.is_empty() {
        store.change(&made.project, &made.id, |note| add_problems(note, problems))?;
    }
    Ok(())
}

/// How the names of the pictures and videos of a fix that didn't do it start.
pub const STILL_WRONG: &str = "still-wrong-";

/// Adds the picture to what you just said about a fix that didn't do it. Gives the number of that,
/// which `again_clip` needs.
pub fn again_at_once(store: &Store, project: &str, id: &str, kept: &Kept, drawn: &[Mark]) -> Result<usize> {
    let folder = store.folder(project, id)?;
    let number = store.change(project, id, |_| {})?.still_wrong.len();
    if let Some(still) = &kept.still {
        let marked = (!drawn.is_empty()).then(|| marks::drawn_on(still, drawn));
        let saved = picture(&folder, &format!("{STILL_WRONG}{number}.png"), marked.as_ref().unwrap_or(still));
        store.change_page(project, id, |note| match saved {
            // It isn't there if you took it back meanwhile.
            Ok(name) => said(note, number, |again| again.picture = name),
            Err(problem) => add_problems(note, vec![problem.to_string()]),
        })?;
    }
    Ok(number)
}

/// Adds the clip to it.
pub fn again_clip(store: &Store, project: &str, id: &str, kept: &Kept, number: usize) -> Result<()> {
    if kept.frames.is_empty() {
        return Ok(());
    }
    let name = format!("{STILL_WRONG}{number}.mp4");
    let path = store.folder(project, id)?.join(&name);
    let written = clip::write(&kept.frames, kept.length, &path);
    if written.is_err() {
        let _ = fs::remove_file(&path);
    }
    store.change_page(project, id, |note| match written {
        Ok(()) => said(note, number, |again| again.clip = name),
        Err(problem) => add_problems(note, vec![problem.to_string()]),
    })
}

fn said(note: &mut Note, number: usize, change: impl FnOnce(&mut Again)) {
    if let Some(again) = number.checked_sub(1).and_then(|at| note.still_wrong.get_mut(at)) {
        change(again);
    }
}

/// Writes down what couldn't be saved, after what was missing already.
fn add_problems(note: &mut Note, problems: Vec<String>) {
    let before = std::mem::take(&mut note.problem);
    let all = Some(before).filter(|problem| !problem.is_empty()).into_iter().chain(problems);
    note.problem = all.collect::<Vec<_>>().join(" ");
}

fn picture(folder: &Path, name: &str, still: &Still) -> Result<String> {
    image::save_buffer(folder.join(name), &still.rgba, still.width, still.height, image::ColorType::Rgba8)?;
    Ok(name.into())
}

fn thumbnail(folder: &Path, still: &Still) -> Result<String> {
    let name = "thumbnail.jpg";
    fs::write(folder.join(name), small_jpeg(&mut Resizer::new(), &still.rgba, still.width, still.height)?)?;
    Ok(name.into())
}

/// Pictures from the clip, named by how long before or after the shortcut they were showing.
fn pictures(folder: &Path, kept: &Kept) -> Result<Vec<String>> {
    fs::create_dir_all(folder.join("frames"))?;
    let mut names = Vec::new();
    for (index, (moment, jpeg)) in clip::pictures(&kept.frames, kept.length, kept.after).iter().enumerate() {
        let when = match moment {
            Moment::Before(time) => format!("{:.1}s-before", time.as_secs_f64()),
            Moment::After(time) => format!("{:.1}s-after", time.as_secs_f64()),
        };
        let name = format!("frames/{:02}-{when}.jpg", index + 1);
        fs::write(folder.join(&name), jpeg)?;
        names.push(name);
    }
    Ok(names)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::marks::Shape;
    use crate::note::Status;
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
            after: Duration::from_secs(1),
            ..Kept::default()
        };
        at_once(&store, &made, &kept).unwrap();
        let note = store.list().remove(0).note;
        assert!(note.picture == "picture.png" && note.clip.is_empty(), "the picture doesn't wait for the clip");
        clip(&store, &made, &kept).unwrap();

        let note = store.list().remove(0).note;
        assert_eq!(note.text, "The door is stuck");
        assert_eq!(image::open(made.folder.join(&note.picture)).unwrap().width(), 320);
        assert!(made.folder.join(&note.thumbnail).is_file() && !note.thumbnail.is_empty());
        assert_eq!((note.frames.len(), note.frames[0].as_str()), (9, "frames/01-1.0s-before.jpg"));
        assert_eq!(note.frames[8], "frames/09-1.0s-after.jpg");
        assert!(note.frames.iter().all(|name| made.folder.join(name).is_file()));
        // A computer without Windows' video encoder still gets all the rest, and is told why.
        assert_eq!(made.folder.join("clip.mp4").is_file(), !note.clip.is_empty());
        assert_ne!(note.clip.is_empty(), note.problem.is_empty(), "{}", note.problem);
    }

    #[test]
    fn a_picture_you_drew_on_is_saved_with_and_without_it() {
        let folder = tempfile::tempdir().unwrap();
        let store = Store::new(folder.path().to_path_buf());
        let marks = vec![Mark { shape: Shape::Circle, from: (0.25, 0.25), to: (0.75, 0.75) }];
        let note = Note { text: "Here".into(), marks: marks.clone(), ..Note::default() };
        let made = store.create("Feast", &note, Local::now()).unwrap();
        let still = Still { width: 320, height: 200, rgba: [0u8, 0, 0, 255].repeat(320 * 200) };
        at_once(&store, &made, &Kept { still: Some(still), ..Kept::default() }).unwrap();

        let note = store.list().remove(0).note;
        assert_eq!((note.marked_picture.as_str(), note.marks), ("marked.png", marks));
        let at = |name: &str| image::open(made.folder.join(name)).unwrap().into_rgba8().get_pixel(80, 100).0;
        assert_eq!((at(&note.picture), at(&note.marked_picture)), ([0, 0, 0, 255], [255, 201, 60, 255]));
    }

    #[test]
    fn what_is_still_wrong_gets_its_own_picture() {
        let folder = tempfile::tempdir().unwrap();
        let (store, made) = made(folder.path(), "");
        store.change("Feast", &made.id, |note| (note.status, note.fix) = (Status::Check, "Oiled it".into())).unwrap();
        store.send_back("Feast", &made.id, "It squeaks").unwrap();
        let still = Still { width: 4, height: 4, rgba: [9u8, 9, 9, 255].repeat(16) };
        again_at_once(&store, "Feast", &made.id, &Kept { still: Some(still), ..Kept::default() }, &[]).unwrap();
        let note = store.list().remove(0).note;
        assert_eq!((note.still_wrong[0].picture.as_str(), note.picture.as_str()), ("still-wrong-1.png", ""));
        assert!(made.folder.join("still-wrong-1.png").is_file() && note.problem.is_empty());
        assert!(fs::read_to_string(made.folder.join("note.md")).unwrap().contains("still-wrong-1.png"));
    }

    #[test]
    fn a_picture_that_fails_leaves_the_words_and_says_why() {
        let folder = tempfile::tempdir().unwrap();
        let (store, made) = made(folder.path(), "Recording was paused.");
        fs::create_dir(made.folder.join("picture.png")).unwrap();
        let still = Still { width: 1, height: 1, rgba: vec![0, 0, 0, 255] };
        at_once(&store, &made, &Kept { still: Some(still), ..Kept::default() }).unwrap();
        let note = store.list().remove(0).note;
        assert_eq!((note.text.as_str(), note.picture.as_str()), ("The door is stuck", ""));
        assert!(note.problem.starts_with("Recording was paused. A picture"), "{}", note.problem);
    }
}
