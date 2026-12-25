//! The picture or video Claude made of a fix, before it goes into a note's folder: whether it's
//! really one, and whether the notebook can play it.

use std::fs::{self, File};
use std::io::{Read, Seek, SeekFrom};
use std::path::{Component, PathBuf, Prefix};

use crate::error::{Error, Result};

const LARGEST: u64 = 500 * 1024 * 1024;

/// What a file is, by how it begins. The ending of its name is what the copy in the note gets.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Kind {
    Picture(&'static str),
    Mp4,
    WebM,
}

impl Kind {
    pub fn name(self) -> String {
        let ending = match self {
            Self::Picture(ending) => ending,
            Self::Mp4 => "mp4",
            Self::WebM => "webm",
        };
        format!("fix.{ending}")
    }
}

/// The file Claude named, if it's one on this computer. Asking for one on another computer would
/// tell that computer who you are, and a note's text could have led Claude to it.
fn on_this_computer(named: &str) -> Result<PathBuf> {
    let path = PathBuf::from(named.trim().trim_matches('"'));
    let local = match path.components().next() {
        Some(Component::Prefix(prefix)) => matches!(prefix.kind(), Prefix::Disk(_) | Prefix::VerbatimDisk(_)),
        _ => cfg!(not(windows)),
    };
    if !path.is_absolute() || !local {
        return Err(Error::said(format!("Give the full path of a file on this computer, not \"{named}\".")));
    }
    let about = fs::metadata(&path).map_err(|_| Error::said(format!("There's no file at \"{named}\".")))?;
    if !about.is_file() || about.len() == 0 {
        return Err(Error::said(format!("\"{named}\" isn't a file with something in it.")));
    }
    if about.len() > LARGEST {
        return Err(Error::said(format!("\"{named}\" is over 500 MB. Make it shorter or smaller.")));
    }
    Ok(path)
}

pub fn picture(named: &str) -> Result<(PathBuf, Kind)> {
    let path = on_this_computer(named)?;
    match kind(&mut File::open(&path)?)? {
        Some(kind @ Kind::Picture(_)) => Ok((path, kind)),
        _ => Err(Error::said(format!("\"{named}\" isn't a PNG, JPEG or WebP picture."))),
    }
}

pub fn video(named: &str) -> Result<(PathBuf, Kind)> {
    let path = on_this_computer(named)?;
    let mut file = File::open(&path)?;
    match kind(&mut file)? {
        Some(Kind::Mp4) => match why_it_wont_play(&mut file)? {
            Some(why) => Err(Error::said(format!(
                "Dogear can't play \"{named}\": {why}. Make it again as H.264 in yuv420p, with ffmpeg's \
                 `-c:v libx264 -pix_fmt yuv420p` say."
            ))),
            None => Ok((path, Kind::Mp4)),
        },
        Some(Kind::WebM) => Ok((path, Kind::WebM)),
        _ => Err(Error::said(format!("\"{named}\" isn't an MP4 or WebM video."))),
    }
}

fn kind(file: &mut File) -> Result<Option<Kind>> {
    let mut start = Vec::new();
    file.take(16).read_to_end(&mut start)?;
    Ok(match start.as_slice() {
        [0x89, b'P', b'N', b'G', ..] => Some(Kind::Picture("png")),
        [0xff, 0xd8, 0xff, ..] => Some(Kind::Picture("jpg")),
        [b'R', b'I', b'F', b'F', _, _, _, _, b'W', b'E', b'B', b'P', ..] => Some(Kind::Picture("webp")),
        [_, _, _, _, b'f', b't', b'y', b'p', ..] => Some(Kind::Mp4),
        [0x1a, 0x45, 0xdf, 0xa3, ..] => Some(Kind::WebM),
        _ => None,
    })
}

/// The part of an MP4 that says what's in it. The rest can be very long, so it's skipped.
fn about_the_video(file: &mut File) -> Result<Option<Vec<u8>>> {
    let length = file.metadata()?.len();
    let mut at = 0;
    while at + 8 <= length {
        file.seek(SeekFrom::Start(at))?;
        let mut head = [0; 16];
        file.read_exact(&mut head[..8])?;
        let mut size = u64::from(u32::from_be_bytes([head[0], head[1], head[2], head[3]]));
        let mut body = 8;
        if size == 1 && at + 16 <= length {
            file.read_exact(&mut head[8..])?;
            size = u64::from_be_bytes([head[8], head[9], head[10], head[11], head[12], head[13], head[14], head[15]]);
            body = 16;
        } else if size == 0 {
            size = length - at;
        }
        if size < body || at.saturating_add(size) > length {
            return Ok(None);
        }
        if &head[4..8] == b"moov" {
            let mut about = Vec::new();
            file.take(size - body).read_to_end(&mut about)?;
            return Ok(Some(about));
        }
        at += size;
    }
    Ok(None)
}

/// Windows plays H.264 with 8 bits and 4:2:0 colour. Its profile, after "avcC", says which it is.
/// Recording a screen with ffmpeg gives another one unless it's asked for.
fn why_it_wont_play(file: &mut File) -> Result<Option<&'static str>> {
    let Some(about) = about_the_video(file)? else { return Ok(Some("the file isn't complete")) };
    let after = |name: &[u8]| about.windows(4).position(|here| here == name).map(|at| &about[at + 4..]);
    if after(b"avc1").or_else(|| after(b"avc3")).is_none() {
        return Ok(Some("its video isn't H.264"));
    }
    Ok(match after(b"avcC") {
        Some([_, 66 | 77 | 88 | 100, ..]) => None,
        _ => Some("its colours are stored in a way Windows doesn't play"),
    })
}

#[cfg(test)]
pub mod tests {
    use super::*;
    use std::path::Path;

    fn part(name: &[u8], inside: &[u8]) -> Vec<u8> {
        [&(inside.len() as u32 + 8).to_be_bytes()[..], name, inside].concat()
    }

    /// The parts of an MP4 that are looked at. 100 is H.264's usual profile.
    pub fn mp4(codec: &[u8], profile: u8) -> Vec<u8> {
        let about = [&b"....."[..], codec, b"......", b"avcC", &[1, profile, 0, 40]].concat();
        [part(b"ftyp", b"isomavc1"), part(b"mdat", &[7; 900]), part(b"moov", &about)].concat()
    }

    fn at(folder: &Path, name: &str, bytes: &[u8]) -> String {
        fs::write(folder.join(name), bytes).unwrap();
        folder.join(name).display().to_string()
    }

    #[test]
    fn its_what_its_bytes_say_not_its_name() {
        let folder = tempfile::tempdir().unwrap();
        let picture_at = |bytes: &[u8]| picture(&at(folder.path(), "after.png", bytes)).map(|(_, kind)| kind.name());
        assert_eq!(picture_at(b"\x89PNG\r\n\x1a\n...").unwrap(), "fix.png");
        assert_eq!(picture_at(b"\xff\xd8\xff\xe0....").unwrap(), "fix.jpg");
        assert!(picture_at(b"my passwords").is_err() && picture_at(b"").is_err());
        assert!(picture_at(&mp4(b"avc1", 100)).is_err());
    }

    #[test]
    fn a_video_that_wouldnt_play_is_refused_and_says_why() {
        let folder = tempfile::tempdir().unwrap();
        let said = |bytes: &[u8]| match video(&at(folder.path(), "after.mp4", bytes)) {
            Ok((_, kind)) => kind.name(),
            Err(problem) => problem.to_string(),
        };
        assert_eq!(said(&mp4(b"avc1", 100)), "fix.mp4");
        assert_eq!(said(b"\x1a\x45\xdf\xa3 and the rest"), "fix.webm");
        assert!(said(&mp4(b"hvc1", 100)).contains("isn't H.264"));
        assert!(said(&mp4(b"avc1", 244)).contains("yuv420p"));
        let whole = mp4(b"avc1", 100);
        assert!(said(&whole[..whole.len() - 9]).contains("isn't complete"));
    }

    #[test]
    fn only_a_file_on_this_computer() {
        for named in [r"\\elsewhere\share\fix.png", "//elsewhere/share/fix.png", "fix.png", r"..\fix.png", ""] {
            assert!(picture(named).unwrap_err().to_string().starts_with("Give the full path"), "{named}");
        }
        assert!(picture(r"C:\not\there.png").is_err());
        assert!(picture(&tempfile::tempdir().unwrap().path().display().to_string()).is_err());
    }
}
