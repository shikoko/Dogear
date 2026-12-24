//! A note's pictures for Claude, only from its own folder, and no larger than Claude looks at them.

use std::fs;
use std::path::{Component, Path};

use image::ImageReader;
use image::imageops::FilterType;
use jpeg_encoder::{ColorType, Encoder};

use crate::error::{Error, Result};
use crate::note::Note;
use crate::store::Listed;

/// Claude makes anything larger smaller itself.
const LONGEST: u32 = 1568;
const AT_ONCE: usize = 8;

/// The pictures a note has, the main one first.
pub fn names(note: &Note) -> Vec<&str> {
    let tries = note.still_wrong.iter().map(|again| &again.fix_picture);
    [&note.marked_picture, &note.picture]
        .into_iter()
        .chain(&note.frames)
        .chain(tries)
        .chain([&note.fix_picture])
        .map(String::as_str)
        .filter(|name| !name.is_empty())
        .collect()
}

pub fn see(listed: &Listed, asked: &[String]) -> Result<Vec<(String, Vec<u8>)>> {
    let names = names(&listed.note);
    let Some(main) = names.first() else { return Err(Error::said("This note has no pictures.")) };
    if asked.len() > AT_ONCE {
        return Err(Error::said(format!("Ask for up to {AT_ONCE} pictures at once.")));
    }
    let wanted = if asked.is_empty() { vec![*main] } else { asked.iter().map(String::as_str).collect() };
    wanted
        .into_iter()
        .map(|name| {
            let name = name.trim().replace('\\', "/");
            if !names.contains(&name.as_str()) {
                return Err(Error::said(format!(
                    "This note has no picture called \"{name}\". It has: {}.",
                    names.join(", ")
                )));
            }
            let jpeg = small(&listed.folder, &name)?;
            Ok((name, jpeg))
        })
        .collect()
}

/// The names are read from the note's file, which anything can write, so they're checked again.
fn small(folder: &Path, name: &str) -> Result<Vec<u8>> {
    let gone = || Error::said(format!("The picture \"{name}\" isn't in the note's folder."));
    let path = fs::canonicalize(folder.join(name)).map_err(|_| gone())?;
    let plain = Path::new(name).components().all(|part| matches!(part, Component::Normal(_)));
    if !plain || !path.starts_with(fs::canonicalize(folder)?) || !path.is_file() {
        return Err(gone());
    }
    let reader = ImageReader::open(&path)?.with_guessed_format()?;
    if !reader.format().is_some_and(|format| format.reading_enabled()) {
        return Err(Error::said(format!(
            "\"{name}\" is a kind of picture that can't be made smaller here. Open it in the note's folder."
        )));
    }
    let picture = reader.decode()?;
    let large = picture.width().max(picture.height()) > LONGEST;
    let picture = if large { picture.resize(LONGEST, LONGEST, FilterType::Triangle) } else { picture }.into_rgb8();
    let mut jpeg = Vec::new();
    let (width, height) = (picture.width() as u16, picture.height() as u16);
    Encoder::new(&mut jpeg, 85)
        .encode(&picture, width, height, ColorType::Rgb)
        .map_err(|problem| Error::said(format!("The picture \"{name}\" couldn't be made smaller: {problem}")))?;
    Ok(jpeg)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn note_with(names: &[&str]) -> (tempfile::TempDir, Listed) {
        let folder = tempfile::tempdir().unwrap();
        let inside = folder.path().join("note");
        fs::create_dir_all(inside.join("frames")).unwrap();
        for place in [folder.path().join("private.png"), inside.join("picture.png"), inside.join("other.png")] {
            image::RgbImage::from_pixel(3840, 2160, image::Rgb([9, 90, 200])).save(place).unwrap();
        }
        let note = Note {
            picture: "picture.png".into(),
            frames: names.iter().map(ToString::to_string).collect(),
            ..Note::default()
        };
        let listed = Listed {
            project: "Town".into(),
            id: "a".into(),
            folder: inside,
            note,
            unreadable: String::new(),
            fix_stamp: 0,
        };
        (folder, listed)
    }

    #[test]
    fn a_picture_is_made_smaller_and_keeps_its_shape() {
        let (_folder, listed) = note_with(&[]);
        let shown = see(&listed, &[]).unwrap();
        let read = image::load_from_memory(&shown[0].1).unwrap();
        assert_eq!((shown[0].0.as_str(), read.width(), read.height()), ("picture.png", 1568, 882));
    }

    #[test]
    fn nothing_outside_the_note_is_shown_whatever_its_file_says() {
        let (folder, listed) = note_with(&["../private.png", "frames/../../private.png"]);
        let outside = folder.path().join("private.png").display().to_string();
        for name in ["../private.png", "frames/../../private.png", &outside, "other.png", "note.json"] {
            assert!(see(&listed, &[name.to_string()]).is_err(), "{name}");
        }
    }
}
