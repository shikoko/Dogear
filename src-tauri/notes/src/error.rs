//! What can go wrong, in words that can be shown as they are.

use serde::{Serialize, Serializer};

#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("{0}")]
    Said(String),
    #[error("A file couldn't be read or written: {0}")]
    File(#[from] std::io::Error),
    #[error("A note couldn't be read: {0}")]
    Json(#[from] serde_json::Error),
    #[error("A picture couldn't be made: {0}")]
    Picture(#[from] image::ImageError),
    #[error("The window couldn't be recorded: {0}")]
    Capture(String),
    #[error("Windows doesn't let this window be recorded. That's usual while an app opens or closes.")]
    Refused,
    #[error("The clip couldn't be made: {0}")]
    Clip(String),
    #[cfg(feature = "app")]
    #[error(transparent)]
    Tauri(#[from] tauri::Error),
}

pub type Result<T> = std::result::Result<T, Error>;

impl Error {
    pub fn said(words: impl Into<String>) -> Self {
        Self::Said(words.into())
    }
}

impl Serialize for Error {
    fn serialize<S: Serializer>(&self, serializer: S) -> std::result::Result<S::Ok, S::Error> {
        serializer.serialize_str(&self.to_string())
    }
}
