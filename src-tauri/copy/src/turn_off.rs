//! Turning the cloud copy off: the notes there are deleted, and then the server.

use crate::cloudflare::{Cloudflare, Made};
use crate::server::Server;
use crate::{Problem, Result};

/// Deletes the copy. Gives what you'd have to delete yourself, in words, or nothing. If it can't be deleted now, that's a
/// problem, and it can be tried again.
pub fn turn_off(server: &Server, cloudflare: &Cloudflare, made: &Made) -> Result<String> {
    let name = &made.name;
    match server.empty() {
        Ok(()) => match cloudflare.take_away(made) {
            Ok(()) => Ok(String::new()),
            Err(Problem::Offline) => Err(Problem::Offline),
            Err(_) => Ok(format!(
                "The notes in the cloud are deleted. Dogear's empty server is still in your Cloudflare account, and the key \
                 doesn't let Dogear delete it. You can delete everything called {name} there."
            )),
        },
        // Either there's no connection, or you deleted the server at Cloudflare, or the key.
        Err(problem) => match cloudflare.is_there(made) {
            Ok(true) => Err(problem),
            Ok(false) if cloudflare.take_away(made).is_ok() => Ok(String::new()),
            Err(Problem::Offline) => Err(Problem::Offline),
            _ => Ok(format!(
                "Dogear can't delete the copy, as the server or the key was deleted at Cloudflare. The storage called {name} \
                 may still have notes in it. Delete it in your Cloudflare account."
            )),
        },
    }
}
