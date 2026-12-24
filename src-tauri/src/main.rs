// No console window beside the app.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::process::ExitCode;

fn main() -> ExitCode {
    // Claude starts it this way (mcp.rs). It has no window, and it's there beside a Dogear that's open.
    if std::env::args().nth(1).as_deref() == Some("mcp") {
        return dogear_lib::mcp::run();
    }
    dogear_lib::app::run();
    ExitCode::SUCCESS
}
