//! The icon by the clock. Dogear lives there: closing the notebook doesn't stop it.

use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager, Wry};

use crate::state::Dogear;
use crate::windows;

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

    let mut tray = TrayIconBuilder::with_id("dogear").tooltip("Dogear").menu(&menu).show_menu_on_left_click(false);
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
        "quit" => app.exit(0),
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

pub fn set_paused(app: &AppHandle, paused: bool) -> crate::error::Result<()> {
    app.state::<Dogear>().change_settings(app, |settings| {
        settings.paused = paused;
        Ok(())
    })?;
    tick(app);
    Ok(())
}

fn tick(app: &AppHandle) {
    let _ = app.state::<Pause>().0.set_checked(app.state::<Dogear>().settings().paused);
}
