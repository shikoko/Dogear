//! Where the notebook was, so that it opens there again: after you quit Dogear, and after an update.
//!
//! It's kept in `.window.json`, beside the settings. The setup reads it too, to show an update on the
//! same screen (`setup/src/screen.rs`).

use std::fs;
use std::path::PathBuf;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, WebviewWindow};

use crate::error::Result;
use crate::state::Dogear;
use crate::store::write_whole;
use crate::target::{self, Edges};
use crate::turns::lock;
use crate::windows::{self, NOTEBOOK, edges};

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Place {
    /// The window, as it is when it isn't maximized.
    window: Edges,
    maximized: bool,
    /// The whole screen it's on, and its scaling.
    screen: Edges,
    scale: f64,
}

/// Opens the notebook where it was. It stays kept there until you move it, also if it can't open
/// there now, as when that screen is off.
pub fn open(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(NOTEBOOK)
        && let Ok(text) = fs::read_to_string(file(app))
        && let Ok(was) = serde_json::from_str(&text)
    {
        put_back(&window, &was);
    }
    windows::show_notebook(app);
    let now = now(app);
    *lock(&app.state::<Dogear>().placed) = now;
}

/// Keeps where the notebook is now, if that's news. Dogear works without it, so nothing is said if it can't be kept.
pub fn keep(app: &AppHandle) {
    // Asking where a window is can wait for the thread the windows are on. That one can be waiting for the lock.
    let Some(now) = now(app) else { return };
    let dogear = app.state::<Dogear>();
    let mut placed = lock(&dogear.placed);
    let news = placed.as_ref() != Some(&now) || !file(app).exists();
    if news && write(app, &now).is_ok() {
        *placed = Some(now);
    }
}

fn file(app: &AppHandle) -> PathBuf {
    app.state::<Dogear>().store.root().join(".window.json")
}

fn write(app: &AppHandle, place: &Place) -> Result<()> {
    write_whole(&file(app), &serde_json::to_vec_pretty(place)?)
}

fn now(app: &AppHandle) -> Option<Place> {
    let window = app.get_webview_window(NOTEBOOK)?;
    let monitor = window.current_monitor().ok()??;
    let screen = edges(*monitor.position(), *monitor.size());
    let room = edges(monitor.work_area().position, monitor.work_area().size);
    let (back, maximized) = target::goes_back_to(window.hwnd().ok()?.0 as isize)?;
    let at = if maximized || window.is_minimized().ok()? {
        moved(back, (room.0 - screen.0, room.1 - screen.1))
    } else {
        // Beside another window, Windows says it goes back to where it was before that.
        edges(window.outer_position().ok()?, window.outer_size().ok()?)
    };
    // Dragged to the top of another screen, it still goes back to the one it came from.
    let window = if maximized && !holds(screen, middle(at)) { fit(at, 1.0, room) } else { at };
    Some(Place { window, maximized, screen, scale: monitor.scale_factor() })
}

fn put_back(window: &WebviewWindow, was: &Place) {
    let Ok(hwnd) = window.hwnd() else { return };
    let screens = window.available_monitors().unwrap_or_default();
    let there =
        screens.iter().any(|it| edges(*it.position(), *it.size()) == was.screen && it.scale_factor() == was.scale);
    let at = if there {
        was.window
    } else {
        let Some((room, scale)) = windows::screen_of(window.app_handle(), was.screen) else { return };
        fit(was.window, scale / was.scale, room)
    };
    target::put(hwnd.0 as isize, at);
    if was.maximized {
        let _ = window.maximize();
    }
}

fn moved(at: Edges, by: (i32, i32)) -> Edges {
    (at.0 + by.0, at.1 + by.1, at.2 + by.0, at.3 + by.1)
}

fn middle(at: Edges) -> (i32, i32) {
    (at.0 + (at.2 - at.0) / 2, at.1 + (at.3 - at.1) / 2)
}

fn holds(screen: Edges, (x, y): (i32, i32)) -> bool {
    (screen.0..screen.2).contains(&x) && (screen.1..screen.3).contains(&y)
}

/// The window on a screen with this much room, this much larger: near where it was, and always whole.
fn fit(window: Edges, larger: f64, room: Edges) -> Edges {
    let side = |from: i32, to: i32, most: i32| ((f64::from(to - from) * larger).round() as i32).min(most);
    let width = side(window.0, window.2, room.2 - room.0);
    let height = side(window.1, window.3, room.3 - room.1);
    let left = window.0.min(room.2 - width).max(room.0);
    let top = window.1.min(room.3 - height).max(room.1);
    (left, top, left + width, top + height)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A main screen with a taskbar.
    const ROOM: Edges = (0, 0, 1920, 1040);

    #[test]
    fn from_a_screen_that_is_gone_it_comes_whole_onto_the_main_one() {
        // One on the right, one on the left, and one above.
        assert_eq!(fit((2500, 200, 3600, 940), 1.0, ROOM), (820, 200, 1920, 940));
        assert_eq!(fit((-1800, 200, -700, 940), 1.0, ROOM), (0, 200, 1100, 940));
        assert_eq!(fit((300, -900, 1400, -160), 1.0, ROOM), (300, 0, 1400, 740));
    }

    #[test]
    fn it_looks_as_large_on_a_screen_with_another_scale() {
        assert_eq!(fit((100, 100, 1100, 800), 1.5, (0, 0, 3840, 2080)), (100, 100, 1600, 1150));
        assert_eq!(fit((2000, 100, 4200, 1580), 0.5, ROOM), (820, 100, 1920, 840));
        // Never larger than the screen.
        assert_eq!(fit((2000, 100, 4200, 1580), 1.0, ROOM), ROOM);
    }

    #[test]
    fn a_window_belongs_to_the_screen_its_middle_is_on() {
        let right = (1920, 0, 3840, 1080);
        assert!(holds(right, middle((1800, 100, 2900, 840))));
        assert!(!holds(right, middle((900, 100, 2000, 840))));
        assert!(holds((-1920, 0, 0, 1080), middle((-1800, 100, -700, 840))));
    }

    #[test]
    fn the_setup_reads_which_screen_it_was() {
        let place =
            Place { window: (2000, 50, 3100, 790), maximized: true, screen: (1920, 0, 3840, 1080), scale: 1.25 };
        let kept = serde_json::to_value(&place).unwrap();
        assert_eq!(kept["screen"], serde_json::json!([1920, 0, 3840, 1080]));
        assert_eq!(serde_json::from_value::<Place>(kept).unwrap(), place);
    }
}
