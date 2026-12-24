//! Puts the app together and runs it.

use crate::state::Dogear;
use crate::{settings, tray, windows};

pub fn run() {
    let app = tauri::Builder::default()
        // First, so a second copy does nothing but bring up the one that's running.
        .plugin(tauri_plugin_single_instance::init(|app, _, _| windows::show_notebook(app)))
        .plugin(tauri_plugin_opener::init())
        .manage(Dogear::open(settings::home()))
        .on_window_event(windows::on_event)
        .setup(|app| {
            tray::add(app.handle())?;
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
