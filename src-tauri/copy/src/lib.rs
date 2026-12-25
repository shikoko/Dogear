//! The cloud copy, from this computer's side: puts a server in the person's own Cloudflare account, sends it the notes of
//! the projects they turned on, and does here what an AI did there. The server itself is in cloud/, beside src-tauri.

pub mod cloudflare;
mod kept;
mod key;
mod problem;
pub mod round;
pub mod server;
mod turn_off;
pub mod update;
pub mod version;
pub mod what;

pub use kept::Kept;
pub use problem::{Problem, Result};
pub use turn_off::turn_off;
