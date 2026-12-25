//! Which screen an update's window opens on: the one Dogear was on. The app keeps that in `.window.json`, beside its
//! settings (`src/place.rs`).

use serde::Deserialize;
use tauri::WebviewWindow;

use crate::platform;

/// What the app keeps, as far as it matters here.
#[derive(Deserialize)]
struct Place {
    /// Left, top, right, bottom.
    screen: (i32, i32, i32, i32),
}

/// The middle of the screen Dogear was on.
fn middle(kept: &str) -> Option<(f64, f64)> {
    let (left, top, right, bottom) = serde_json::from_str::<Place>(kept).ok()?.screen;
    let half = |from: i32, to: i32| (f64::from(from) + f64::from(to)) / 2.0;
    Some((half(left, right), half(top, bottom)))
}

/// Puts the window in the middle of that screen. It stays where it is if the screen is off, or was never kept.
pub(super) fn follow_dogear(window: &WebviewWindow) {
    let kept = platform::notes_folder().and_then(|folder| std::fs::read_to_string(folder.join(".window.json")).ok());
    let Some((x, y)) = kept.as_deref().and_then(middle) else { return };
    if let Ok(Some(screen)) = window.monitor_from_point(x, y) {
        // It has to be there before it's centered: the screen can have another scale, and so another size for it.
        let _ = window.set_position(*screen.position());
        let _ = window.center();
    }
}

#[cfg(test)]
mod tests {
    use super::middle;

    #[test]
    fn finds_the_screen_dogear_was_on() {
        let kept = r#"{ "window": [2000, 50, 3100, 790], "maximized": false, "screen": [1920, 0, 3840, 1080], "scale": 1.25 }"#;
        assert_eq!(middle(kept), Some((2880.0, 540.0)));
        assert_eq!(middle(r#"{ "screen": [-1280, -200, 0, 824] }"#), Some((-640.0, 312.0)));
        assert_eq!((middle("{}"), middle("")), (None, None));
    }
}
