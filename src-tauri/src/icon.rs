//! Dogear's icon by the clock, on the taskbar and in its windows, in the size the screen shows
//! it. Tauri only has the one of 32 pixels, and Windows blurs it to make it fit.

use tauri::image::Image;
use tauri::{AppHandle, Manager};

use crate::{target, tray};

/// How wide each one is, and the picture. They're drawn by `tools/icons/draw.mjs`.
const DRAWN: [(u32, &[u8]); 10] = [
    (16, include_bytes!("../icons/small/16.png")),
    (20, include_bytes!("../icons/small/20.png")),
    (24, include_bytes!("../icons/small/24.png")),
    (28, include_bytes!("../icons/small/28.png")),
    (30, include_bytes!("../icons/small/30.png")),
    (32, include_bytes!("../icons/small/32.png")),
    (36, include_bytes!("../icons/small/36.png")),
    (40, include_bytes!("../icons/small/40.png")),
    (42, include_bytes!("../icons/small/42.png")),
    (48, include_bytes!("../icons/small/48.png")),
];

/// Before the screen's scaling: by the clock and in a window, and on the taskbar.
const SMALL: f64 = 16.0;
const TASKBAR: f64 = 24.0;

/// The smallest one that fills this many pixels: 24 by the clock at 150%.
fn drawn(wanted: f64) -> (u32, &'static [u8]) {
    let [.., last] = DRAWN;
    DRAWN.into_iter().find(|(size, _)| f64::from(*size) >= wanted.round()).unwrap_or(last)
}

/// Puts the right one by the clock, for the screen the clock is on, and in every window and on
/// its taskbar button, for the screen it's on.
pub fn fit(app: &AppHandle) {
    if let Ok(Some(screen)) = app.primary_monitor()
        && let Ok(icon) = Image::from_bytes(drawn(SMALL * screen.scale_factor()).1)
    {
        tray::set_icon(app, icon);
    }
    for window in app.webview_windows().values() {
        let scale = window.scale_factor().unwrap_or(1.0);
        if let Ok(icon) = Image::from_bytes(drawn(SMALL * scale).1) {
            let _ = window.set_icon(icon);
        }
        if let Ok(hwnd) = window.hwnd() {
            let (size, png) = drawn(TASKBAR * scale);
            target::set_taskbar_icon(hwnd.0 as isize, png, size);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_drawing_is_as_wide_as_it_says() {
        for (size, png) in DRAWN {
            let icon = Image::from_bytes(png).unwrap();
            assert_eq!((icon.width(), icon.height()), (size, size));
        }
    }

    #[test]
    fn each_scale_of_the_screen_has_its_own_drawing() {
        let scales = [1.0, 1.25, 1.5, 1.75, 2.0];
        assert_eq!(scales.map(|scale| drawn(SMALL * scale).0), [16, 20, 24, 28, 32]);
        assert_eq!(scales.map(|scale| drawn(TASKBAR * scale).0), [24, 30, 36, 42, 48]);
    }

    #[test]
    fn between_two_drawings_the_larger_one_is_used() {
        assert_eq!(drawn(17.0).0, 20);
        assert_eq!(drawn(400.0).0, 48);
    }
}
