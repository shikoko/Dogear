//! Dogear's own windows.

use tauri::{AppHandle, Manager, PhysicalPosition, PhysicalSize, WebviewWindow, Window, WindowEvent};

use crate::error::Result;
use crate::target::{self, Edges};
use crate::{icon, note_box, place};

pub const NOTEBOOK: &str = "notebook";
pub const NOTE: &str = "note";

/// The note box's size, before the screen's scaling. With a step in it, it's as tall as that needs (`src/lib/fit.ts`).
const BOX: (f64, f64) = (520.0, 212.0);
/// The most the picture measures while you draw on it, and the room for your words and the tools under it.
const LARGEST: (f64, f64) = (960.0, 720.0);
const UNDER: f64 = 132.0;
/// The words and the tools need this much, beside a tall picture.
const NARROWEST: f64 = 620.0;
/// The gap between the note box and the edges of the window it's about.
const GAP: f64 = 24.0;

/// What the note box has to have room for.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Room {
    /// Your words, or a step that needs this much height.
    Small(f64),
    /// A picture of this size, to draw on.
    Large((u32, u32)),
}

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

/// This window is the note box.
pub fn is_note(app: &AppHandle, hwnd: isize) -> bool {
    app.get_webview_window(NOTE).and_then(|window| window.hwnd().ok()).is_some_and(|note| note.0 as isize == hwnd)
}

pub fn note_showing(app: &AppHandle) -> bool {
    app.get_webview_window(NOTE).is_some_and(|window| window.is_visible().unwrap_or(false))
}

/// You can see one of the two.
pub fn any_showing(app: &AppHandle) -> bool {
    notebook_showing(app) || note_showing(app)
}

/// Closing the notebook only hides it: Dogear carries on by the clock. Closing the note box
/// throws the note away, like Escape. On a screen with another scale, the icon changes too. Where the
/// notebook is gets kept when you go elsewhere, as Windows can also end Dogear without a word.
pub fn on_event(window: &Window, event: &WindowEvent) {
    if let WindowEvent::ScaleFactorChanged { .. } = event {
        icon::fit(window.app_handle());
    }
    if let (NOTEBOOK, WindowEvent::Focused(false) | WindowEvent::CloseRequested { .. }) = (window.label(), event) {
        place::keep(window.app_handle());
    }
    if let WindowEvent::CloseRequested { api, .. } = event {
        api.prevent_close();
        if window.label() == NOTE {
            note_box::discard(window.app_handle());
        } else {
            let _ = window.hide();
        }
    }
}

/// Where the note box goes: near the bottom left of the window it's about, and always whole
/// on the screen.
fn spot(about: Edges, screen: Edges, size: (i32, i32), gap: i32) -> (i32, i32) {
    let fit = |wanted: i32, from: i32, to: i32| wanted.min(to).max(from);
    let left = fit(about.0 + gap, screen.0, screen.2 - size.0);
    let top = fit(about.3 - gap - size.1, screen.1, screen.3 - size.1);
    (left, top)
}

/// How large the note box is with this picture in it to draw on, on a screen with this much room.
fn large(picture: (u32, u32), room: (f64, f64)) -> (f64, f64) {
    let (width, height) = (f64::from(picture.0.max(1)), f64::from(picture.1.max(1)));
    let most = (LARGEST.0.min(room.0), LARGEST.1.min(room.1 - UNDER));
    let scale = (most.0 / width).min(most.1 / height);
    ((width * scale).max(NARROWEST).min(room.0), height * scale + UNDER)
}

/// How tall the small box is for this much height, on a screen with this much room. It's never lower than for a note.
fn tall(height: f64, room: f64) -> f64 {
    height.min(room).max(BOX.1)
}

pub fn edges(at: PhysicalPosition<i32>, size: PhysicalSize<u32>) -> Edges {
    (at.x, at.y, at.x + size.width as i32, at.y + size.height as i32)
}

/// The part of the screen the window is on that's free of the taskbar, and its scaling.
pub fn screen_of(app: &AppHandle, about: Edges) -> Option<(Edges, f64)> {
    let middle = (f64::from(about.0 + about.2) / 2.0, f64::from(about.1 + about.3) / 2.0);
    let found = app.monitor_from_point(middle.0, middle.1).ok().flatten();
    let monitor = found.or_else(|| app.primary_monitor().ok().flatten())?;
    let area = monitor.work_area();
    Some((edges(area.position, area.size), monitor.scale_factor()))
}

/// Shows the note box by the window it's about, ready to type in.
pub fn show_note(app: &AppHandle, about: Option<Edges>, needs: Room) -> Result<()> {
    let Some(window) = app.get_webview_window(NOTE) else { return Ok(()) };
    if let Some((screen, scale)) = screen_of(app, about.unwrap_or_default()) {
        let scaled = |side: f64| (side * scale).round() as i32;
        let room = room_on(screen, scale);
        let size = match needs {
            Room::Small(height) => (BOX.0, tall(height, room.1)),
            Room::Large(picture) => large(picture, room),
        };
        let size = (scaled(size.0), scaled(size.1));
        put(&window, spot(about.unwrap_or(screen), screen, size, scaled(GAP)), size)?;
    }
    window.show()?;
    window.set_focus()?;
    // Windows can refuse that, and leave the keyboard with the app in front.
    target::bring_up(window.hwnd()?.0 as isize);
    Ok(())
}

/// Makes the small box this tall. Its lower left corner stays where it is, and the keyboard with whoever has it.
pub fn fit_note(app: &AppHandle, height: f64) -> Result<()> {
    let Some(window) = app.get_webview_window(NOTE) else { return Ok(()) };
    let (at, size) = (window.outer_position()?, window.inner_size()?);
    let now = edges(at, size);
    let Some((screen, scale)) = screen_of(app, now) else { return Ok(()) };
    let size = (size.width as i32, (tall(height, room_on(screen, scale).1) * scale).round() as i32);
    put(&window, spot(now, screen, size, 0), size)
}

/// How much of the screen the note box can take, before the scaling.
fn room_on(screen: Edges, scale: f64) -> (f64, f64) {
    let side = |from: i32, to: i32| f64::from(to - from) / scale - 2.0 * GAP;
    (side(screen.0, screen.2), side(screen.1, screen.3))
}

fn put(window: &WebviewWindow, (left, top): (i32, i32), size: (i32, i32)) -> Result<()> {
    // Moving to a screen with other scaling resizes a window, so the size comes second.
    window.set_position(PhysicalPosition::new(left, top))?;
    window.set_size(PhysicalSize::new(size.0 as u32, size.1 as u32))?;
    Ok(())
}

/// Puts a window of this size in the bottom left corner of the one it's about. What it shows keeps its own distance from
/// the edges.
pub fn put_in_corner(window: &WebviewWindow, about: Option<Edges>, size: (f64, f64)) -> Result<()> {
    let Some((screen, scale)) = screen_of(window.app_handle(), about.unwrap_or_default()) else { return Ok(()) };
    let size = ((size.0 * scale).round() as i32, (size.1 * scale).round() as i32);
    put(window, spot(about.unwrap_or(screen), screen, size, 0), size)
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
    fn the_large_box_fits_the_picture_and_the_screen() {
        assert_eq!(large((3840, 2160), (1872.0, 992.0)), (960.0, 540.0 + UNDER));
        // A small screen, and a tall picture.
        assert_eq!(large((1600, 900), (1232.0, 582.0)), (800.0, 582.0));
        assert_eq!(large((500, 1000), (1872.0, 992.0)), (NARROWEST, 720.0 + UNDER));
    }

    #[test]
    fn the_small_box_grows_upwards_and_no_taller_than_the_screen() {
        let room = room_on((0, 0, 1920, 1040), 1.25);
        assert_eq!((tall(0.0, room.1), tall(331.0, room.1), tall(2000.0, room.1)), (BOX.1, 331.0, 784.0));
        // A screen that's too low for it.
        assert_eq!(tall(300.0, 150.0), BOX.1);
        let now = (24, 804, 544, 1016);
        assert_eq!(spot(now, SCREEN, (520, 331), 0), (24, 685));
        assert_eq!(spot((24, 685, 544, 1016), SCREEN, (520, 212), 0), (24, 804));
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
