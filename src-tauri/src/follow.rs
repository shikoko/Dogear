//! Records whichever app on the list is in front, and stops when you've gone elsewhere.

use std::thread;
use std::time::{Duration, Instant};

use tauri::{AppHandle, Manager};

use crate::error::Error;
use crate::settings::Settings;
use crate::state::{Dogear, Recording};
use crate::target::{self, Target};

const LOOK_EVERY: Duration = Duration::from_millis(333);
/// How long you can be elsewhere before the recording is stopped and forgotten. Switching
/// windows goes through a moment with something else in front.
const PATIENCE: Duration = Duration::from_secs(2);
/// How long to leave a window alone once it's clear that it can't be recorded.
const TRY_AGAIN: Duration = Duration::from_secs(5);
/// How long an app is taken to be opening while Windows doesn't let its window be recorded. A big
/// game can show a picture first that isn't a proper window.
const OPENING: Duration = Duration::from_secs(120);
/// The same for anything else that goes wrong, which is seldom about opening.
const SETTLING: Duration = Duration::from_secs(5);

/// What's in front, as far as recording goes.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Front {
    /// One of Dogear's own windows.
    Dogear,
    /// An app on the list.
    Listed,
    /// Any other app, or nothing.
    Other,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Step {
    /// Record the window in front.
    Record,
    /// Leave things as they are.
    Leave,
    /// Stop recording, and forget what was recorded.
    Stop,
}

/// What to do now. `away` is since when there has been nothing to record.
pub fn decide(front: Front, paused: bool, away: &mut Option<Instant>, now: Instant) -> Step {
    if !paused && front != Front::Other {
        *away = None;
        return if front == Front::Listed { Step::Record } else { Step::Leave };
    }
    let since = *away.get_or_insert(now);
    if now.duration_since(since) >= PATIENCE { Step::Stop } else { Step::Leave }
}

/// What the notebook says about an app on the list that can't be recorded.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Say {
    /// It's closing, or in between two windows.
    Nothing,
    Waiting,
    Problem,
}

/// `refused` is whether Windows says that there's nothing to record in this window, `opened` whether the
/// app had a window that could be recorded before, and `failing` how long it hasn't worked now.
fn say(refused: bool, opened: bool, failing: Duration) -> Say {
    if failing >= if refused { OPENING } else { SETTLING } {
        Say::Problem
    } else if opened {
        Say::Nothing
    } else {
        Say::Waiting
    }
}

/// An app on the list that came to the front and can't be recorded, or not yet.
struct Trying {
    window: Target,
    since: Instant,
    /// When the last try was, once the notebook says that there's a problem.
    problem: Option<Instant>,
}

/// What's remembered from one look to the next.
#[derive(Default)]
struct Follower {
    away: Option<Instant>,
    trying: Option<Trying>,
    /// The process of the app that was recorded last.
    recorded: Option<u32>,
}

/// Starts looking, for as long as the app runs.
pub fn start(app: AppHandle) {
    thread::spawn(move || {
        let mut follower = Follower::default();
        loop {
            follower.look(&app);
            thread::sleep(LOOK_EVERY);
        }
    });
}

impl Follower {
    fn look(&mut self, app: &AppHandle) {
        let dogear = app.state::<Dogear>();
        let settings = dogear.settings();
        let window = target::front();
        let front = match &window {
            Some(window) if window.pid == std::process::id() => Front::Dogear,
            Some(window) if settings.project(&window.exe).is_some() => Front::Listed,
            _ => Front::Other,
        };
        let now = Instant::now();
        match (decide(front, settings.paused, &mut self.away, now), window) {
            (Step::Record, Some(window)) => self.record(app, &settings, window, now),
            (Step::Leave, _) if front == Front::Dogear && !settings.paused => self.look_behind(app, &settings, now),
            (Step::Stop, _) => {
                self.trying = None;
                dogear.recorder.stop();
                dogear.set_recording(app, Recording::default());
            }
            _ => {}
        }
    }

    /// Dogear's own windows change nothing, but the app behind them can finish opening, or close.
    fn look_behind(&mut self, app: &AppHandle, settings: &Settings, now: Instant) {
        let dogear = app.state::<Dogear>();
        let trying = self.trying.as_ref().map(|trying| trying.window.clone());
        let opening = trying.is_some();
        let Some(window) = trying.or_else(|| dogear.recording().window) else { return };
        let listed = settings.project(&window.exe).is_some();
        if listed && target::there(&window) {
            if opening {
                self.record(app, settings, window, now);
            }
            return;
        }
        // Of an app that has closed, the last seconds stay for the note you may be writing.
        if !listed {
            dogear.recorder.stop();
        }
        self.trying = None;
        dogear.set_recording(app, Recording::default());
    }

    fn record(&mut self, app: &AppHandle, settings: &Settings, window: Target, now: Instant) {
        let before = self.trying.as_ref().filter(|trying| trying.window.pid == window.pid);
        if before
            .filter(|trying| trying.window.hwnd == window.hwnd)
            .and_then(|trying| trying.problem)
            .is_some_and(|at| now.duration_since(at) < TRY_AGAIN)
        {
            return;
        }
        let since = before.map_or(now, |trying| trying.since);
        let dogear = app.state::<Dogear>();
        let Err(problem) = dogear.recorder.follow(window.hwnd, Duration::from_secs(settings.seconds)) else {
            self.trying = None;
            self.recorded = Some(window.pid);
            return dogear.set_recording(app, Recording { window: Some(window), ..Recording::default() });
        };
        let opened = self.recorded == Some(window.pid);
        if opened && dogear.recorder.window().is_some() {
            // A menu or a small window of the app, say. The app's other window is still being recorded.
            self.trying = None;
            return;
        }
        if !opened {
            // You've gone to another app, so what was recorded of the last one is forgotten.
            dogear.recorder.stop();
        }
        let refused = matches!(problem, Error::Refused);
        let say = say(refused, opened || !target::there(&window), now.duration_since(since));
        self.trying = Some(Trying { window: window.clone(), since, problem: (say == Say::Problem).then_some(now) });
        let recording = match say {
            Say::Nothing => Recording::default(),
            Say::Waiting => Recording { waiting: Some(window), ..Recording::default() },
            Say::Problem => {
                let project =
                    settings.project(&window.exe).map_or(window.exe.as_str(), |folder| settings.name_of(folder));
                Recording { problem: format!("{project}: {problem}"), ..Recording::default() }
            }
        };
        dogear.set_recording(app, recording);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// What's decided for each thing in front, looking once a second.
    fn steps(fronts: &[Front], paused: bool) -> Vec<Step> {
        let zero = Instant::now();
        let mut away = None;
        let times = (0..).map(|second| zero + Duration::from_secs(second));
        fronts.iter().zip(times).map(|(front, now)| decide(*front, paused, &mut away, now)).collect()
    }

    #[test]
    fn an_app_on_the_list_is_recorded() {
        assert_eq!(steps(&[Front::Listed, Front::Listed], false), [Step::Record, Step::Record]);
    }

    #[test]
    fn dogears_own_windows_change_nothing() {
        assert_eq!(steps(&[Front::Dogear; 5], false), [Step::Leave; 5]);
    }

    #[test]
    fn going_elsewhere_stops_it_after_two_seconds() {
        let fronts = [Front::Listed, Front::Other, Front::Other, Front::Other];
        assert_eq!(steps(&fronts, false), [Step::Record, Step::Leave, Step::Leave, Step::Stop]);
    }

    #[test]
    fn coming_back_starts_the_wait_again() {
        let fronts = [Front::Other, Front::Other, Front::Listed, Front::Other, Front::Other];
        assert_eq!(steps(&fronts, false), [Step::Leave, Step::Leave, Step::Record, Step::Leave, Step::Leave]);
    }

    #[test]
    fn pausing_stops_it_whatever_is_in_front() {
        for front in [Front::Listed, Front::Dogear, Front::Other] {
            assert_eq!(steps(&[front; 3], true), [Step::Leave, Step::Leave, Step::Stop]);
        }
    }

    #[test]
    fn an_app_that_opens_is_waited_for_and_one_that_closes_says_nothing() {
        let after = |refused, opened, seconds| say(refused, opened, Duration::from_secs(seconds));
        assert_eq!((after(true, false, 0), after(true, false, 119)), (Say::Waiting, Say::Waiting));
        assert_eq!((after(false, false, 0), after(false, false, 4)), (Say::Waiting, Say::Waiting));
        assert_eq!((after(true, true, 0), after(false, true, 4)), (Say::Nothing, Say::Nothing));
    }

    #[test]
    fn what_never_works_is_said_in_the_end() {
        for opened in [false, true] {
            assert_eq!(say(true, opened, OPENING), Say::Problem);
            assert_eq!(say(false, opened, SETTLING), Say::Problem);
        }
    }
}
