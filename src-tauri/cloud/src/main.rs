//! Answers one message from an AI, in the cloud copy's server (cloud/src/tools.ts beside src-tauri). The server gives the
//! message on standard input, with the notes as files in memory, and gets the answer on standard output.

use std::io;
use std::path::PathBuf;
use std::process::ExitCode;

use dogear_notes::error::Result;
use dogear_notes::mcp::cloud;

/// Where the server puts the notes.
const NOTES: &str = "/notes";

fn answer() -> Result<()> {
    let question = serde_json::from_reader(io::stdin().lock())?;
    let reply = cloud::answer(PathBuf::from(NOTES), question)?;
    Ok(serde_json::to_writer(io::stdout().lock(), &reply)?)
}

fn main() -> ExitCode {
    match answer() {
        Ok(()) => ExitCode::SUCCESS,
        Err(problem) => {
            eprintln!("{problem}");
            ExitCode::FAILURE
        }
    }
}
