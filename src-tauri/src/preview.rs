//! Pictures for Dogear's own windows, as addresses an image can have.

use base64::Engine;
use base64::prelude::BASE64_STANDARD;
use fast_image_resize::Resizer;
use jpeg_encoder::{ColorType, Encoder};

use crate::capture::small_jpeg;
use crate::marks::Still;
use crate::state::Dogear;

/// How wide and tall a picture in the strip can be, for a screen at twice the usual scaling.
const TINY: (u32, u32) = (160, 90);

pub fn address(jpeg: &[u8]) -> String {
    format!("data:image/jpeg;base64,{}", BASE64_STANDARD.encode(jpeg))
}

pub fn small(still: &Still) -> Option<String> {
    let jpeg = small_jpeg(&mut Resizer::new(), &still.rgba, still.width, still.height).ok()?;
    Some(address(&jpeg))
}

/// A picture from the clip, made small enough to show eight at once.
pub fn tiny(jpeg: &[u8]) -> Option<String> {
    let picture = image::load_from_memory(jpeg).ok()?.thumbnail(TINY.0, TINY.1).into_rgb8();
    let mut small = Vec::new();
    let (width, height) = (picture.width() as u16, picture.height() as u16);
    Encoder::new(&mut small, 80).encode(&picture, width, height, ColorType::Rgb).ok()?;
    Some(address(&small))
}

/// What an app looks like: now, if it's being recorded, or else in its newest note.
pub fn of_app(dogear: &Dogear, exe: &str) -> Option<String> {
    let same = |other: &str| other.eq_ignore_ascii_case(exe);
    if dogear.recording().window.is_some_and(|window| same(&window.exe)) {
        return dogear.recorder.latest().map(|jpeg| address(&jpeg));
    }
    let newest = dogear.store.list().into_iter().find(|made| same(&made.note.app) && !made.note.picture.is_empty())?;
    let picture = image::open(newest.folder.join(&newest.note.picture)).ok()?.into_rgba8();
    small(&Still { width: picture.width(), height: picture.height(), rgba: picture.into_raw() })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_picture_for_the_strip_is_tiny_and_keeps_its_shape() {
        let rgba = [20u8, 90, 200, 255].repeat(1280 * 640);
        let jpeg = small_jpeg(&mut Resizer::new(), &rgba, 1280, 640).unwrap();
        let made = tiny(&jpeg).unwrap();
        let bytes = BASE64_STANDARD.decode(made.strip_prefix("data:image/jpeg;base64,").unwrap()).unwrap();
        let read = image::load_from_memory(&bytes).unwrap();
        assert_eq!((read.width(), read.height()), (160, 80));
    }
}
