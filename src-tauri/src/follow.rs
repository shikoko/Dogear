//! Records whichever app on the list is in front, and stops when you've gone elsewhere.

use std::thread;
use std::time::{Duration, Instant};

use tauri::{AppHandle, Manager};

use crate::state::Dogear;
use crate::target;

const LOOK_EVERY: Duration = Duration::from_millis(333);
/// How long you can be elsewhere before the recording is stopped and forgotten. Switching
/// windows goes through a moment with something else in front.
const PATIENCE: Duration = Duration::from_secs(2);
/// How long to leave a window alone after it couldn't be recorded.
const TRY_AGAIN: Duration = Duration::from_secs(5);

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

/// Starts looking, for as long as the app runs.
pub fn start(app: AppHandle) {
    thread::spawn(move || {
        let mut away = None;
        let mut failed: Option<(isize, Instant)> = None;
        loop {
            look(&app, &mut away, &mut failed);
            thread::sleep(LOOK_EVERY);
        }
    });
}

fn look(app: &AppHandle, away: &mut Option<Instant>, failed: &mut Option<(isize, Instant)>) {
    let dogear = app.state::<Dogear>();
    let settings = dogear.settings();
    let window = target::front();
    let front = match &window {
        Some(window) if window.pid == std::process::id() => Front::Dogear,
        Some(window) if settings.project(&window.exe).is_some() => Front::Listed,
        _ => Front::Other,
    };
    let now = Instant::now();
    match (decide(front, settings.paused, away, now), window) {
        (Step::Record, Some(window)) => {
            if failed.is_some_and(|(hwnd, at)| hwnd == window.hwnd && now.duration_since(at) < TRY_AGAIN) {
                return;
            }
            match dogear.recorder.follow(window.hwnd, Duration::from_secs(settings.seconds)) {
                Ok(()) => {
                    *failed = None;
                    dogear.set_recording(app, Some(window), String::new());
                }
                Err(problem) => {
                    *failed = Some((window.hwnd, now));
                    dogear.set_recording(app, None, format!("{}: {problem}", window.exe));
                }
            }
        }
        (Step::Stop, _) => {
            dogear.recorder.stop();
            dogear.set_recording(app, None, String::new());
        }
        _ => {}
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
}
