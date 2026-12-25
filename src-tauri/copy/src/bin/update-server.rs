//! Updates the cloud copy's server from GitHub (.github/workflows/cloud-server.yml). The key and the address of the
//! server's page come from the repository's secrets: docs/releasing.md says how to make them.

use std::env;
use std::process::ExitCode;

use dogear_copy::cloudflare::Cloudflare;
use dogear_copy::update::{Place, Updated};
use dogear_copy::version::{can_set_up, version};

fn main() -> ExitCode {
    let secret = |name| env::var(name).unwrap_or_default().trim().to_string();
    match update(&secret("CLOUDFLARE_KEY"), &secret("CLOUDFLARE_SERVER")) {
        Ok(words) => {
            println!("::notice::{words}");
            ExitCode::SUCCESS
        }
        Err(problem) => {
            println!("::error::{problem}");
            ExitCode::FAILURE
        }
    }
}

fn update(key: &str, page: &str) -> Result<String, String> {
    if key.is_empty() && page.is_empty() {
        return Ok("There's no server to update. docs/releasing.md says how to add yours.".into());
    }
    if !can_set_up() {
        return Err("This was built without the server.".into());
    }
    let place =
        Place::find(page).ok_or("CLOUDFLARE_SERVER isn't the address of a Dogear server's page at Cloudflare.")?;
    let updated = Cloudflare::new(key).and_then(|cloudflare| cloudflare.update_at(&place));
    match updated.map_err(|problem| place.hidden(&problem.to_string()))? {
        Updated::Yes => Ok(format!("The server is now {}.", version())),
        Updated::No => Ok("The server that's there is newer, so it stays.".into()),
    }
}
