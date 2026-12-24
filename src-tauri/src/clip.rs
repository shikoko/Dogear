//! Makes the clip: an MP4 to watch, and a few pictures from it for Claude, which can look at
//! pictures but not at video.

use std::path::Path;
use std::sync::Arc;
use std::time::Duration;

use fast_image_resize::images::{Image, ImageRef};
use fast_image_resize::{FilterType, PixelType, ResizeAlg, ResizeOptions, Resizer};
use image::{DynamicImage, RgbImage, imageops};
use windows_capture::encoder::{
    AudioSettingsBuilder, ContainerSettingsBuilder, VideoEncoder, VideoSettingsBuilder, VideoSettingsSubType,
};

use crate::capture::RATE;
use crate::error::{Error, Result};
use crate::ring::ClipFrame;

/// How many pictures Claude gets from before the shortcut. After it, there's one a second.
const PICTURES: usize = 8;

/// How long the video shows one picture.
const ONE: Duration = Duration::from_nanos(1_000_000_000 / RATE as u64);

/// When a picture was showing.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Moment {
    Before(Duration),
    After(Duration),
}

/// The picture showing at a moment: the last one that came before it.
fn showing(frames: &[ClipFrame], at: Duration) -> usize {
    frames.iter().rposition(|frame| frame.offset <= at).unwrap_or(0)
}

/// Which picture the video shows at each step. Pictures don't come exactly on time, so two can
/// come within one step and none in the next. Each may be shown up to a step early or late, so
/// that both are seen, instead of one being left out and the other shown twice.
fn steps(frames: &[ClipFrame], length: Duration) -> Vec<usize> {
    let count = (length.as_secs_f64() * f64::from(RATE)).ceil().max(1.0) as u32;
    let mut next = 0;
    (0..=count)
        .map(|number| {
            let at = Duration::from_secs(1) * number / RATE;
            let index = next.clamp(showing(frames, at.saturating_sub(ONE)), showing(frames, at + ONE));
            next = index + 1;
            index
        })
        .collect()
}

/// Pictures spread evenly over the clip, whose last `after` came after the shortcut.
/// A window that didn't change gives fewer, as the same picture isn't given twice.
pub fn pictures(frames: &[ClipFrame], length: Duration, after: Duration) -> Vec<(Moment, Arc<[u8]>)> {
    let mut chosen = Vec::new();
    let mut previous = None;
    if frames.is_empty() {
        return chosen;
    }
    let before = length.saturating_sub(after);
    let earlier = (0..PICTURES as u32).map(|step| before * step / (PICTURES as u32 - 1));
    let later = (1..=after.as_secs()).map(Duration::from_secs);
    let moments = earlier
        .map(|at| (at, Moment::Before(before.saturating_sub(at))))
        .chain(later.map(|since| (before + since, Moment::After(since))));
    for (at, moment) in moments {
        let index = showing(frames, at);
        if previous != Some(index) {
            chosen.push((moment, frames[index].jpeg.clone()));
            previous = Some(index);
        }
    }
    chosen
}

/// The picture showing at each of a few moments, evenly spread: a strip to look at. A window
/// that didn't change gives the same picture again.
pub fn strip(frames: &[ClipFrame], length: Duration) -> Vec<Arc<[u8]>> {
    if frames.is_empty() {
        return Vec::new();
    }
    let moment = |step| length * step as u32 / (PICTURES as u32 - 1);
    (0..PICTURES).map(|step| frames[showing(frames, moment(step))].jpeg.clone()).collect()
}

/// Fits a picture into the video's size, for a window that was resized while recording. That can be
/// hundreds of pictures, so it uses the same quick way to resize as the recording.
fn fitted(resizer: &mut Resizer, picture: DynamicImage, width: u32, height: u32) -> Result<RgbImage> {
    let picture = picture.into_rgb8();
    let (from_width, from_height) = picture.dimensions();
    if (from_width, from_height) == (width, height) {
        return Ok(picture);
    }
    let failed = |problem: String| Error::Clip(problem);
    let scale = f64::min(f64::from(width) / f64::from(from_width), f64::from(height) / f64::from(from_height));
    let side = |from: u32, most: u32| ((f64::from(from) * scale).round() as u32).clamp(1, most);
    let mut small = Image::new(side(from_width, width), side(from_height, height), PixelType::U8x3);
    let from = ImageRef::new(from_width, from_height, picture.as_raw(), PixelType::U8x3);
    let how = ResizeOptions::new().resize_alg(ResizeAlg::Convolution(FilterType::Bilinear));
    resizer.resize(&from.map_err(|e| failed(e.to_string()))?, &mut small, &how).map_err(|e| failed(e.to_string()))?;

    let (left, top) = ((width - small.width()) / 2, (height - small.height()) / 2);
    let small = RgbImage::from_raw(small.width(), small.height(), small.into_vec())
        .ok_or_else(|| failed("a picture couldn't be resized".into()))?;
    let mut page = RgbImage::new(width, height);
    imageops::replace(&mut page, &small, i64::from(left), i64::from(top));
    Ok(page)
}

/// The bytes Windows' encoder takes: blue first, and the bottom row first.
fn for_encoder(picture: &RgbImage) -> Vec<u8> {
    picture.rows().rev().flat_map(|row| row.flat_map(|pixel| [pixel[2], pixel[1], pixel[0], 255])).collect()
}

pub fn write(frames: &[ClipFrame], length: Duration, path: &Path) -> Result<()> {
    let failed = |problem: String| Error::Clip(problem);
    let Some(last) = frames.last() else { return Err(failed("nothing was recorded".into())) };
    let size = image::load_from_memory(&last.jpeg)?;
    let (width, height) = (size.width(), size.height());
    let video = VideoSettingsBuilder::new(width, height)
        .sub_type(VideoSettingsSubType::H264)
        .bitrate(8_000_000)
        .frame_rate(RATE);
    let mut encoder = VideoEncoder::new(
        video,
        AudioSettingsBuilder::default().disabled(true),
        ContainerSettingsBuilder::default(),
        path,
    )
    .map_err(|e| failed(e.to_string()))?;

    // A steady rate, holding a picture for as long as it was showing.
    let mut resizer = Resizer::new();
    let mut held: Option<(usize, Vec<u8>)> = None;
    for (number, index) in steps(frames, length).into_iter().enumerate() {
        let at = Duration::from_secs(1) * number as u32 / RATE;
        if held.as_ref().is_none_or(|(shown, _)| *shown != index) {
            let picture = image::load_from_memory(&frames[index].jpeg)?;
            held = Some((index, for_encoder(&fitted(&mut resizer, picture, width, height)?)));
        }
        if let Some((_, bytes)) = &held {
            let ticks = (at.as_nanos() / 100) as i64;
            encoder.send_frame_buffer(bytes, ticks).map_err(|e| failed(e.to_string()))?;
        }
    }
    encoder.finish().map_err(|e| failed(e.to_string()))
}

#[cfg(test)]
mod tests {
    use std::time::Instant;

    use super::*;
    use crate::pace::Pace;

    fn frame(ms: u64, name: &str) -> ClipFrame {
        ClipFrame { offset: Duration::from_millis(ms), jpeg: Arc::from(name.as_bytes()) }
    }

    #[test]
    fn claude_gets_pictures_from_the_whole_clip() {
        let frames: Vec<ClipFrame> = (0..100).map(|n| frame(n * 100, &n.to_string())).collect();
        let chosen = pictures(&frames, Duration::from_secs(10), Duration::ZERO);
        assert_eq!(chosen.len(), PICTURES);
        assert_eq!(chosen[0].0, Moment::Before(Duration::from_secs(10)));
        assert_eq!(chosen[PICTURES - 1].0, Moment::Before(Duration::ZERO));
        assert_eq!(&*chosen[PICTURES - 1].1, b"99");

        let chosen = pictures(&frames, Duration::from_secs(10), Duration::from_secs(3));
        assert_eq!(chosen.len(), PICTURES + 3);
        assert_eq!((chosen[PICTURES - 1].0, &*chosen[PICTURES - 1].1), (Moment::Before(Duration::ZERO), &b"70"[..]));
        assert_eq!((chosen[PICTURES].0, &*chosen[PICTURES].1), (Moment::After(Duration::from_secs(1)), &b"80"[..]));
    }

    /// How many different pictures the video shows, of a window that changes this often, with
    /// each picture up to 8 ms late.
    fn shown(changes: u64, starts: u64) -> (usize, usize) {
        let (mut pace, zero) = (Pace::new(RATE), Instant::now());
        let frames: Vec<ClipFrame> = (0..changes * 10)
            .map(|n| n * 1000 / changes + n * 7919 % 9)
            .filter(|ms| pace.take(zero + Duration::from_millis(*ms)))
            .map(|ms| frame(ms + starts, ""))
            .collect();
        let mut steps = steps(&frames, Duration::from_secs(10));
        steps.dedup();
        (frames.len(), steps.len())
    }

    #[test]
    fn nearly_every_recorded_picture_is_in_the_video() {
        for changes in [24, 30, 37, 45, 60, 75, 144] {
            for starts in [0, 5, 11, 16, 22, 28] {
                let (recorded, shown) = shown(changes, starts);
                assert!(shown + 6 >= recorded, "{changes} a second from {starts} ms: {shown} of {recorded}");
            }
        }
    }

    #[test]
    fn the_video_keeps_time() {
        // A change after a second of nothing, and then nothing again.
        let steps = steps(&[frame(0, "a"), frame(1000, "b")], Duration::from_secs(2));
        assert_eq!(steps.len(), 61);
        assert!((29..=31).contains(&steps.iter().position(|index| *index == 1).unwrap()));
        assert_eq!(steps.last(), Some(&1));
    }

    #[test]
    fn a_still_window_gives_one_picture() {
        assert_eq!(pictures(&[frame(0, "a")], Duration::from_secs(10), Duration::from_secs(3)).len(), 1);
        assert!(pictures(&[], Duration::ZERO, Duration::ZERO).is_empty());
        assert_eq!(strip(&[frame(0, "a")], Duration::from_secs(10)).len(), PICTURES);
        assert!(strip(&[], Duration::ZERO).is_empty());
    }

    #[test]
    fn the_encoder_gets_blue_first_and_the_bottom_row_first() {
        let mut picture = RgbImage::new(1, 2);
        picture.put_pixel(0, 0, image::Rgb([1, 2, 3]));
        picture.put_pixel(0, 1, image::Rgb([4, 5, 6]));
        assert_eq!(for_encoder(&picture), [6, 5, 4, 255, 3, 2, 1, 255]);
    }

    #[test]
    fn a_resized_window_keeps_its_shape() {
        let wide = DynamicImage::ImageRgb8(RgbImage::from_pixel(100, 50, image::Rgb([255; 3])));
        let page = fitted(&mut Resizer::new(), wide, 100, 100).unwrap();
        assert_eq!(page.dimensions(), (100, 100));
        assert_eq!(page.get_pixel(50, 5).0, [0; 3]);
        assert_eq!(page.get_pixel(50, 50).0, [255; 3]);
        // Smaller than the video, and of an odd shape.
        let thin = DynamicImage::ImageRgb8(RgbImage::from_pixel(1, 77, image::Rgb([9; 3])));
        assert_eq!(fitted(&mut Resizer::new(), thin, 1280, 720).unwrap().get_pixel(640, 360).0, [9; 3]);
    }
}
