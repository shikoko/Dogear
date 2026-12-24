//! Dogear's own windows.

use tauri::{AppHandle, Manager, Window, WindowEvent};

pub const NOTEBOOK: &str = "notebook";

pub fn show_notebook(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(NOTEBOOK) {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

/// Closing the notebook only hides it: Dogear carries on by the clock.
pub fn on_event(window: &Window, event: &WindowEvent) {
    if let WindowEvent::CloseRequested { api, .. } = event {
        api.prevent_close();
        let _ = window.hide();
    }
}
