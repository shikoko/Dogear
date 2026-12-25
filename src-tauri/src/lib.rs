//! Dogear: mark what's wrong in any app, with a picture and the last few seconds of video.

// The notes themselves, and what an AI can do with them (notes/).
pub use dogear_notes::{
    edit, error, fix_files, fixed, marks, mcp, note, plan, plan_answers, plan_check, plan_results, plans, settings,
    store, turns,
};

pub mod app;
pub mod capture;
pub mod clip;
mod commands;
mod connect;
mod find_claude;
mod follow;
mod gpu;
mod icon;
mod note_box;
mod notes;
mod pace;
mod pending;
mod plan_page;
mod preview;
pub mod ring;
mod running;
mod save;
mod saving;
mod shortcut;
mod state;
mod step_box;
pub mod target;
mod told;
mod tray;
mod updates;
mod windows;
