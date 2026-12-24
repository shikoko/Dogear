//! Puts the app together and runs it.

use crate::state::Dogear;
use crate::{commands, follow, note_box, settings, shortcut, tray, windows};

pub fn run() {
    let app = tauri::Builder::default()
        // First, so a second copy does nothing but bring up the one that's running.
        .plugin(tauri_plugin_single_instance::init(|app, _, _| windows::show_notebook(app)))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .manage(Dogear::open(settings::home()))
        .on_window_event(windows::on_event)
        .invoke_handler(tauri::generate_handler![
            commands::overview,
            commands::open_apps,
            commands::app_picture,
            commands::add_app,
            commands::remove_app,
            commands::set_seconds,
            commands::set_paused,
            commands::set_shortcut,
            note_box::note_box,
            note_box::add_and_note,
            note_box::save_note,
            note_box::discard_note,
        ])
        .setup(|app| {
            tray::add(app.handle())?;
            shortcut::start(app.handle());
            follow::start(app.handle().clone());
            windows::show_notebook(app.handle());
            Ok(())
        })
        .build(tauri::generate_context!());
    match app {
        Ok(app) => app.run(|_, _| {}),
        // There's no window to say it in.
        Err(problem) => eprintln!("Dogear couldn't start: {problem}"),
    }
}
