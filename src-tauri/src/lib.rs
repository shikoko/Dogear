//! Dogear: mark what's wrong in any app, with a picture and the last few seconds of video.

// The notes themselves, and what an AI can do with them (notes/).
pub use dogear_notes::{
    edit, error, fix_files, fixed, marks, mcp, note, plan, plan_answers, plan_check, plan_results, plans, printed,
    run_line, run_words, runs, settings, store, turns,
};

pub mod app;
mod ask;
pub mod capture;
pub mod clip;
mod cloud;
mod cloud_key;
mod cloud_page;
mod code_folder;
mod commands;
mod connect;
mod find_claude;
mod follow;
mod gpu;
mod icon;
mod in_app;
mod note_box;
mod notes;
mod pace;
mod pending;
mod place;
mod plan_page;
mod preview;
pub mod ring;
mod run_now;
mod run_page;
mod runner;
mod running;
mod save;
mod saving;
mod shortcut;
mod speech;
mod speech_model;
mod speech_page;
mod state;
mod step_box;
mod strip;
pub mod target;
mod there;
mod told;
mod tray;
mod updates;
mod windows;
