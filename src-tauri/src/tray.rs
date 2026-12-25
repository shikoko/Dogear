//! The icon by the clock. Dogear lives there: closing the notebook doesn't stop it.

use tauri::image::Image;
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager, Wry};

use crate::state::Dogear;
use crate::{place, updates, windows};

const ID: &str = "dogear";

/// The menu's Pause recording, to tick when it's paused from the notebook.
struct Pause(CheckMenuItem<Wry>);

pub fn add(app: &AppHandle) -> tauri::Result<()> {
    let paused = app.state::<Dogear>().settings().paused;
    let open = MenuItem::with_id(app, "open", "Open notebook", true, None::<&str>)?;
    let pause = CheckMenuItem::with_id(app, "pause", "Pause recording", true, paused, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
    let line = PredefinedMenuItem::separator(app)?;
    let menu = Menu::with_items(app, &[&open, &pause, &line, &quit])?;
    app.manage(Pause(pause));

    let mut tray = TrayIconBuilder::with_id(ID).tooltip("Dogear").menu(&menu).show_menu_on_left_click(false);
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.on_menu_event(|app, event| match event.id().as_ref() {
        "open" => windows::show_notebook(app),
        "pause" => {
            let paused = app.state::<Dogear>().settings().paused;
            // If it can't be saved, the tick goes back to how things are.
            let _ = set_paused(app, !paused);
            tick(app);
        }
        "quit" => save_and_quit(app),
        _ => {}
    })
    .on_tray_icon_event(|tray, event| {
        if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
            windows::show_notebook(tray.app_handle());
        }
    })
    .build(app)?;
    Ok(())
}

pub fn set_icon(app: &AppHandle, icon: Image<'_>) {
    if let Some(tray) = app.tray_by_id(ID) {
        let _ = tray.set_icon(Some(icon));
    }
}

pub fn set_paused(app: &AppHandle, paused: bool) -> crate::error::Result<()> {
    app.state::<Dogear>().change_settings(app, |settings| {
        settings.paused = paused;
        Ok(())
    })?;
    tick(app);
    Ok(())
}

/// Quits once a note that's being saved has its picture and clip, and installs a new version
/// if there's one waiting. A test plan's command that's still running is stopped.
fn save_and_quit(app: &AppHandle) {
    let app = app.clone();
    std::thread::spawn(move || {
        let dogear = app.state::<Dogear>();
        dogear.command.stop_and_wait();
        let _saved = dogear.saving.all_saved();
        place::keep(&app);
        dogear.speech.stop();
        updates::install_on_quit(&app);
        app.exit(0);
    });
}

fn tick(app: &AppHandle) {
    let _ = app.state::<Pause>().0.set_checked(app.state::<Dogear>().settings().paused);
}
