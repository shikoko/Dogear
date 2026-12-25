//! Deleting something, so that it can be brought back.

use std::path::Path;

use crate::error::Result;

/// To the Recycle Bin.
#[cfg(not(target_family = "wasm"))]
pub(crate) fn bin(path: &Path) -> Result<()> {
    trash::delete(path)
        .map_err(|problem| crate::error::Error::said(format!("It couldn't be moved to the Recycle Bin: {problem}")))
}

/// On a server there's none, and what's there is a copy.
#[cfg(target_family = "wasm")]
pub(crate) fn bin(path: &Path) -> Result<()> {
    if path.is_dir() {
        std::fs::remove_dir_all(path)?
    } else {
        std::fs::remove_file(path)?
    }
    Ok(())
}
