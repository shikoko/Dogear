//! A note that's being written: what was kept when the shortcut was pressed, and what's
//! missing.

use std::thread::JoinHandle;
use std::time::Duration;

use chrono::{DateTime, Local};
use serde::Serialize;

use crate::capture;
use crate::clip;
use crate::note::Note;
use crate::preview;
use crate::ring::ClipFrame;
use crate::save::{Kept, LOG};
use crate::target::Target;
use crate::told::Told;

pub const PAUSED: &str = "Recording was paused, so there's no image or video.";
pub const TOO_SOON: &str = "The app had only just come to the front, so there's no video.";
pub const JUST_ADDED: &str = "The app was only just added, so there's no video.";

/// A note that's being written.
pub struct Pending {
    /// Tells one note from the next, for the window.
    pub number: i64,
    pub target: Target,
    pub pressed: DateTime<Local>,
    /// None for an app that isn't on the list: nothing of it is recorded.
    pub project: Option<String>,
    /// The shortcut was pressed again: the clip is wanted too, not only the picture.
    pub video: bool,
    pub kept: Kept,
    /// Waits for the seconds after the shortcut, then has the whole clip.
    pub whole: Option<JoinHandle<(Vec<ClipFrame>, Duration)>>,
    pub told: Told,
    /// Why a video would have no clip, or a short one.
    pub no_clip: String,
    pub problem: String,
    /// The note box is large, to draw on the picture.
    pub drawing: bool,
}

/// What the note box shows.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct View {
    number: i64,
    exe: String,
    window: String,
    project: Option<String>,
    video: bool,
    /// What switches between an image and a video.
    shortcut: String,
    /// The picture, small, as an address an image can have.
    picture: String,
    /// How wide and tall the full-size picture is.
    picture_size: Option<(u32, u32)>,
    /// A few pictures from the clip, very small, in order.
    strip: Vec<String>,
    /// How long the clip is, in seconds.
    seconds: f64,
    problem: String,
}

impl Pending {
    pub fn view(&self, shortcut: String) -> View {
        let strip = clip::strip(&self.kept.frames, self.kept.length);
        View {
            number: self.number,
            exe: self.target.exe.clone(),
            window: self.target.title.clone(),
            project: self.project.clone(),
            video: self.video,
            shortcut,
            picture: self.kept.still.as_ref().and_then(preview::small).unwrap_or_default(),
            picture_size: self.picture_size(),
            strip: strip.iter().filter_map(|jpeg| preview::tiny(jpeg)).collect(),
            seconds: self.kept.length.as_secs_f64(),
            problem: self.problem(),
        }
    }

    fn picture_size(&self) -> Option<(u32, u32)> {
        self.kept.still.as_ref().map(|still| (still.width, still.height))
    }

    /// The picture's size while it's being drawn on, which the note box makes room for.
    pub fn drawn_on(&self) -> Option<(u32, u32)> {
        self.picture_size().filter(|_| self.drawing)
    }

    pub fn note(&self, text: &str) -> Note {
        Note {
            text: text.to_string(),
            app: self.target.exe.clone(),
            window: self.target.title.clone(),
            at: self.pressed.to_rfc3339(),
            clip_seconds: if self.video { self.kept.length.as_secs_f64() } else { 0.0 },
            problem: self.problem(),
            branch: self.told.branch.clone(),
            log: if self.told.log.is_empty() { String::new() } else { LOG.into() },
            place: self.told.place.clone(),
            ..Note::default()
        }
    }

    /// What's missing. An image has no clip to miss.
    fn problem(&self) -> String {
        let no_clip = if self.video { self.no_clip.as_str() } else { "" };
        [no_clip, &self.problem, &self.told.problem].into_iter().filter(|p| !p.is_empty()).collect::<Vec<_>>().join(" ")
    }

    /// What there is to save, once the seconds after the shortcut have gone by.
    pub fn finished(self) -> Kept {
        let mut kept = Kept { log: self.told.log, ..self.kept };
        if !self.video {
            kept.frames.clear();
            return kept;
        }
        // It's shorter if you went elsewhere meanwhile, which forgets what was recorded.
        let whole = self.whole.and_then(|whole| whole.join().ok());
        if let Some((frames, length)) = whole.filter(|(_, length)| *length > kept.length) {
            kept.after = length - kept.length;
            (kept.frames, kept.length) = (frames, length);
        }
        kept
    }

    /// Takes the full-size picture, or says why there isn't one.
    pub fn take_still(&mut self) {
        match capture::still(self.target.hwnd) {
            Ok(still) => self.kept.still = Some(still),
            Err(problem) => self.problem = problem.to_string(),
        }
    }
}

/// Why the clip is shorter than it's set to be. Recording starts again after you've been in
/// another window, so soon after that there isn't much of it.
pub fn cut_short(recorded: Duration, wanted: Duration) -> String {
    let seconds = recorded.as_secs_f64().round();
    if recorded + Duration::from_secs(1) >= wanted {
        String::new()
    } else if seconds < 1.0 {
        TOO_SOON.into()
    } else {
        let s = if seconds == 1.0 { "" } else { "s" };
        format!("This window had only been in front for {seconds} second{s}, so the video is that short.")
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::thread;

    fn pending(video: bool, no_clip: &str) -> Pending {
        Pending {
            number: 1,
            target: Target { hwnd: 0, pid: 0, exe: "a.exe".into(), title: "A".into() },
            pressed: Local::now(),
            project: Some("A".into()),
            video,
            kept: Kept { length: Duration::from_secs(10), ..Kept::default() },
            whole: None,
            told: Told::default(),
            no_clip: no_clip.into(),
            problem: "The picture failed.".into(),
            drawing: false,
        }
    }

    #[test]
    fn an_image_says_nothing_about_a_clip() {
        let note = pending(false, TOO_SOON).note("Hi");
        assert_eq!((note.clip_seconds, note.problem.as_str()), (0.0, "The picture failed."));
    }

    #[test]
    fn a_video_goes_on_after_the_shortcut() {
        let after = |seconds| {
            let mut pending = pending(true, "");
            pending.whole = Some(thread::spawn(move || (Vec::new(), Duration::from_secs(seconds))));
            let kept = pending.finished();
            (kept.length.as_secs(), kept.after.as_secs())
        };
        assert_eq!(after(13), (13, 3));
        assert_eq!(after(0), (10, 0));
    }

    #[test]
    fn a_short_video_says_why() {
        let after = |ms| cut_short(Duration::from_millis(ms), Duration::from_secs(10));
        assert_eq!((after(10_000).as_str(), after(9_200).as_str(), after(300).as_str()), ("", "", TOO_SOON));
        assert!(after(2_080).contains("for 2 seconds,") && after(1_000).contains("for 1 second,"));
    }

    #[test]
    fn a_video_says_why_it_has_no_clip() {
        assert_eq!(pending(true, "").note("Hi").clip_seconds, 10.0);
        assert_eq!(pending(true, TOO_SOON).note("Hi").problem, format!("{TOO_SOON} The picture failed."));
    }
}
