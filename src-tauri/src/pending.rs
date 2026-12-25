//! A note that's being written: what was kept when the shortcut was pressed, and what's
//! missing.

use std::thread::JoinHandle;
use std::time::Duration;

use chrono::{DateTime, Local};
use serde::Serialize;

use crate::capture;
use crate::clip;
use crate::note::Note;
use crate::note_box::Wanted;
use crate::plans::ListedPlan;
use crate::preview;
use crate::ring::ClipFrame;
use crate::running::Running;
use crate::save::{Kept, LOG};
use crate::settings::Settings;
use crate::store::Listed;
use crate::target::Target;
use crate::told::Told;
use crate::windows::Room;

pub const PAUSED: &str = "Recording was paused, so there's no image or video.";
pub const TOO_SOON: &str = "The app had only just come to the front, so there's no video.";
pub const JUST_ADDED: &str = "The app was only just added, so there's no video.";

pub const NOT_LISTED: &str = "This app isn't on Dogear's list, so there's no image or video.";

/// The step of a test plan that a note is about.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct OnStep {
    pub project: String,
    pub plan: String,
    /// Empty after the last step.
    pub key: String,
    /// "Step 9 of 13"
    pub place: String,
    /// What you're typing is what's wrong at the step.
    pub wrong: bool,
    /// The step was showing before, so Escape goes back to it.
    pub shown: bool,
}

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
    /// How tall the step needs the small box to be, once the page has said so.
    pub height: f64,
    /// The step you're on, if you're testing a plan.
    pub step: Option<OnStep>,
    /// The step is what's showing. You aren't typing a note, or not yet.
    pub reading: bool,
    /// You did something in the app from the step, so what's kept is from before that.
    pub went_on: bool,
}

/// What the note box shows.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct View {
    number: i64,
    exe: String,
    window: String,
    /// What you call it.
    project: Option<String>,
    /// The projects there are, to choose from for an app that isn't on the list.
    pub projects: Vec<String>,
    video: bool,
    /// What switches between an image and a video.
    shortcut: String,
    /// It's the only shortcut, so it's pressed again for that.
    again: bool,
    /// The picture, small, as an address an image can have.
    picture: String,
    /// How wide and tall the full-size picture is.
    picture_size: Option<(u32, u32)>,
    /// A few pictures from the clip, very small, in order.
    strip: Vec<String>,
    /// How long the clip is, in seconds.
    seconds: f64,
    problem: String,
    /// Which step you say is wrong: "Step 9 of 13". Empty for any other note.
    step: String,
    /// Escape goes back to the step.
    back: bool,
    /// You can hold a key and talk.
    pub talk: bool,
    /// The version of the plan's app, in its own words, if that's in front and says it.
    pub version: String,
    /// Shows the step from any app. Empty if there's no such shortcut, or nothing left to do in the plan.
    pub plan_shortcut: String,
    /// The plan, while its step is what's showing.
    pub plan: Option<ListedPlan>,
    /// The note that the step checks.
    pub checks: Option<Listed>,
    /// The apps that could take you to where that note was made.
    pub running: Vec<Running>,
}

impl Pending {
    /// A shortcut was pressed again, or the other one.
    pub fn want(&mut self, wanted: Wanted) {
        self.video = match wanted {
            // Until the app is added there's nothing to choose from.
            Wanted::Either => self.video != self.project.is_some(),
            Wanted::Image => false,
            // At a step nobody asks to add the app.
            Wanted::Video => self.project.is_some() || self.step.is_none(),
            Wanted::Plan => self.video,
        };
    }

    /// From the step to a note about it, on the step you're on now.
    pub fn write(&mut self, key: String, place: String, wrong: bool) {
        self.reading = false;
        self.video = false;
        if let Some(step) = self.step.as_mut() {
            (step.key, step.place, step.wrong, step.shown) = (key, place, wrong, true);
        }
    }

    /// The project the note goes to: the plan's, at a step.
    pub fn goes_to(&self) -> Option<&str> {
        self.step.as_ref().map(|step| step.project.as_str()).or(self.project.as_deref())
    }

    pub fn view(&self, settings: &Settings) -> View {
        let two = settings.two_shortcuts();
        let shortcut = if two && !self.video { &settings.video_shortcut } else { &settings.shortcut };
        // They take a moment, and a step doesn't show them.
        let still = self.kept.still.as_ref().filter(|_| !self.reading);
        let strip = if self.reading { Vec::new() } else { clip::strip(&self.kept.frames, self.kept.length) };
        View {
            number: self.number,
            exe: self.target.exe.clone(),
            window: self.target.title.clone(),
            project: self.goes_to().map(|project| settings.name_of(project).to_string()),
            projects: Vec::new(),
            video: self.video,
            shortcut: shortcut.clone(),
            again: !two,
            picture: still.and_then(preview::small).unwrap_or_default(),
            picture_size: self.picture_size(),
            strip: strip.iter().filter_map(|jpeg| preview::tiny(jpeg)).collect(),
            seconds: self.kept.length.as_secs_f64(),
            problem: self.problem(),
            step: self.step.as_ref().filter(|step| step.wrong).map(|step| step.place.clone()).unwrap_or_default(),
            back: self.step.as_ref().is_some_and(|step| step.shown),
            talk: false,
            version: String::new(),
            plan_shortcut: String::new(),
            plan: None,
            checks: None,
            running: Vec::new(),
        }
    }

    fn picture_size(&self) -> Option<(u32, u32)> {
        self.kept.still.as_ref().map(|still| (still.width, still.height))
    }

    /// What the note box has to have room for: the picture you're drawing on, the step, or your words.
    pub fn needs(&self) -> Room {
        let small = if self.reading { self.height } else { 0.0 };
        self.picture_size().filter(|_| self.drawing).map_or(Room::Small(small), Room::Large)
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
            plan: self.step.as_ref().map(|step| step.plan.clone()).unwrap_or_default(),
            step: self.step.as_ref().map(|step| step.key.clone()).unwrap_or_default(),
            ..Note::default()
        }
    }

    /// What's missing. An image has no clip to miss.
    fn problem(&self) -> String {
        let no_clip = if self.video { self.no_clip.as_str() } else { "" };
        [no_clip, &self.problem, &self.told.problem].into_iter().filter(|p| !p.is_empty()).collect::<Vec<_>>().join(" ")
    }

    /// What there is to save at once: the log and the picture.
    pub fn so_far(&mut self) -> &Kept {
        self.kept.log = std::mem::take(&mut self.told.log);
        &self.kept
    }

    /// What there is to save, once the seconds after the shortcut have gone by.
    pub fn finished(self) -> Kept {
        let mut kept = self.kept;
        if !self.video {
            kept.frames.clear();
            return kept;
        }
        // It ends sooner if the app closed, or you went elsewhere for a while.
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
            height: 0.0,
            step: None,
            reading: false,
            went_on: false,
        }
    }

    #[test]
    fn an_image_says_nothing_about_a_clip() {
        let note = pending(false, TOO_SOON).note("Hi");
        assert_eq!((note.clip_seconds, note.problem.as_str()), (0.0, "The picture failed."));
    }

    #[test]
    fn one_shortcut_switches_and_two_choose() {
        let after = |start: bool, wanted: Wanted| {
            let mut pending = pending(start, "");
            pending.want(wanted);
            pending.video
        };
        assert!(after(false, Wanted::Either) && !after(true, Wanted::Either));
        assert!(after(false, Wanted::Video) && after(true, Wanted::Video));
        assert!(!after(false, Wanted::Image) && !after(true, Wanted::Image));
        let mut unknown = Pending { project: None, ..pending(false, "") };
        unknown.want(Wanted::Either);
        assert!(!unknown.video);
    }

    #[test]
    fn a_note_at_a_step_goes_to_the_plans_project() {
        let on = OnStep { project: "Town".into(), plan: "rain".into(), ..OnStep::default() };
        let mut pending = Pending { project: None, step: Some(on), reading: true, ..pending(false, "") };
        pending.write("look".into(), "Step 2 of 5".into(), true);
        pending.want(Wanted::Video);
        let view = pending.view(&Settings::default());
        assert!(!pending.video && !pending.reading && view.back);
        assert_eq!((view.project.as_deref(), view.step.as_str()), (Some("Town"), "Step 2 of 5"));
        let named = Settings { names: [("Town".into(), "Lantern Town".into())].into(), ..Settings::default() };
        assert_eq!((pending.view(&named).project.as_deref(), pending.goes_to()), (Some("Lantern Town"), Some("Town")));
        let note = pending.note("Dry");
        assert_eq!((note.plan.as_str(), note.step.as_str()), ("rain", "look"));
    }

    #[test]
    fn the_note_box_names_the_shortcut_that_switches() {
        let shown = |video: bool, settings: &Settings| {
            let view = pending(video, "").view(settings);
            (view.shortcut, view.again)
        };
        let one = Settings::default();
        assert_eq!((shown(false, &one), shown(true, &one)), (("Alt+Q".into(), true), ("Alt+Q".into(), true)));
        let two = Settings { video_shortcut: "Alt+W".into(), ..one };
        assert_eq!((shown(false, &two), shown(true, &two)), (("Alt+W".into(), false), ("Alt+Q".into(), false)));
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
