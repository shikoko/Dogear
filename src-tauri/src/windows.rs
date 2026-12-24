//! Dogear's own windows.

use tauri::{AppHandle, Manager, PhysicalPosition, PhysicalSize, Window, WindowEvent};

use crate::error::Result;
use crate::note_box;

pub const NOTEBOOK: &str = "notebook";
pub const NOTE: &str = "note";

/// The note box's size, before the screen's scaling.
const BOX: (f64, f64) = (440.0, 212.0);
/// The gap between the note box and the edges of the window it's about.
const GAP: f64 = 24.0;

pub fn show_notebook(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(NOTEBOOK) {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

/// The notebook has the keyboard.
pub fn notebook_in_front(app: &AppHandle) -> bool {
    app.get_webview_window(NOTEBOOK).is_some_and(|window| window.is_focused().unwrap_or(false))
}

pub fn notebook_showing(app: &AppHandle) -> bool {
    app.get_webview_window(NOTEBOOK)
        .is_some_and(|window| window.is_visible().unwrap_or(false) && !window.is_minimized().unwrap_or(false))
}

/// Closing the notebook only hides it: Dogear carries on by the clock. Closing the note box
/// throws the note away, like Escape.
pub fn on_event(window: &Window, event: &WindowEvent) {
    if let WindowEvent::CloseRequested { api, .. } = event {
        api.prevent_close();
        if window.label() == NOTE {
            note_box::discard(window.app_handle());
        } else {
            let _ = window.hide();
        }
    }
}

/// Left, top, right, bottom, in the screen's own pixels.
type Edges = (i32, i32, i32, i32);

/// Where the note box goes: near the bottom left of the window it's about, and always whole
/// on the screen.
fn spot(about: Edges, screen: Edges, size: (i32, i32), gap: i32) -> (i32, i32) {
    let fit = |wanted: i32, from: i32, to: i32| wanted.min(to).max(from);
    let left = fit(about.0 + gap, screen.0, screen.2 - size.0);
    let top = fit(about.3 - gap - size.1, screen.1, screen.3 - size.1);
    (left, top)
}

/// The part of the screen the window is on that's free of the taskbar, and its scaling.
fn screen_of(app: &AppHandle, about: Edges) -> Option<(Edges, f64)> {
    let middle = (f64::from(about.0 + about.2) / 2.0, f64::from(about.1 + about.3) / 2.0);
    let found = app.monitor_from_point(middle.0, middle.1).ok().flatten();
    let monitor = found.or_else(|| app.primary_monitor().ok().flatten())?;
    let area = monitor.work_area();
    let (left, top) = (area.position.x, area.position.y);
    let edges = (left, top, left + area.size.width as i32, top + area.size.height as i32);
    Some((edges, monitor.scale_factor()))
}

/// Shows the note box by the window it's about, ready to type in.
pub fn show_note(app: &AppHandle, about: Option<Edges>) -> Result<()> {
    let Some(window) = app.get_webview_window(NOTE) else { return Ok(()) };
    if let Some((screen, scale)) = screen_of(app, about.unwrap_or_default()) {
        let scaled = |side: f64| (side * scale).round() as i32;
        let size = (scaled(BOX.0), scaled(BOX.1));
        let (left, top) = spot(about.unwrap_or(screen), screen, size, scaled(GAP));
        // Moving to a screen with other scaling resizes a window, so the size comes second.
        window.set_position(PhysicalPosition::new(left, top))?;
        window.set_size(PhysicalSize::new(size.0 as u32, size.1 as u32))?;
    }
    window.show()?;
    window.set_focus()?;
    Ok(())
}

pub fn hide_note(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(NOTE) {
        let _ = window.hide();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const SCREEN: Edges = (0, 0, 1920, 1040);

    #[test]
    fn the_box_sits_inside_the_bottom_left_corner() {
        assert_eq!(spot((100, 100, 1100, 900), SCREEN, (440, 200), 24), (124, 676));
    }

    #[test]
    fn the_box_stays_whole_on_the_screen() {
        // Full screen, under the taskbar.
        assert_eq!(spot((0, 0, 1920, 1080), SCREEN, (440, 200), 24), (24, 840));
        assert_eq!(spot((1800, 900, 2600, 1500), SCREEN, (440, 200), 24), (1480, 840));
        assert_eq!(spot((-500, -300, 100, 50), SCREEN, (440, 200), 24), (0, 0));
        // A screen to the left of the main one.
        assert_eq!(spot((-1920, 0, 0, 1080), (-1920, 0, 0, 1080), (440, 200), 24), (-1896, 856));
    }
}
