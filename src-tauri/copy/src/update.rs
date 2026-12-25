//! Puts this server in place of the one that's in an account already, with a key that may do nothing else. GitHub does it
//! after a merge that changes the server (.github/workflows/cloud-server.yml). It never learns what Dogear gave that
//! server: Cloudflare hands all of it on to the new one. The notes and who's signed in aren't part of a server, so they
//! stay too.

use std::thread;
use std::time::{Duration, Instant};

use reqwest::StatusCode;
use serde::Deserialize;
use serde_json::json;

use crate::cloudflare::{Cloudflare, NOT_THERE, Refused};
use crate::server::client;
use crate::version::{is_newer, version};
use crate::{Problem, Result};

/// Everything Dogear gives its server (cloudflare.rs), except for the version.
const GIVEN: [&str; 9] =
    ["BOX", "FILES", "OAUTH_KV", "ADDRESS", "FILES_AT", "FILES_ID", "FILES_SECRET", "DOGEAR_HASH", "CODE_HASH"];
/// What Cloudflare says when it has nothing to hand on under a name.
const NOT_GIVEN: i64 = 10057;
/// How long the new one may take to answer.
const PATIENCE: Duration = Duration::from_secs(60);

/// Which server it is. Nobody else should know, and what GitHub writes down can be read by anyone.
pub struct Place {
    account: String,
    name: String,
}

#[derive(Debug, PartialEq, Eq)]
pub enum Updated {
    Yes,
    /// A newer one is there, which stays.
    No,
}

#[derive(Deserialize)]
struct Settings {
    bindings: Vec<Binding>,
}

#[derive(Deserialize)]
struct Binding {
    name: String,
    /// Only for one that isn't secret.
    text: Option<String>,
}

impl Settings {
    fn text(&self, name: &str) -> Option<&str> {
        self.bindings.iter().find(|it| it.name == name)?.text.as_deref()
    }
}

impl Place {
    /// From the address of the server's page at Cloudflare, which has both.
    pub fn find(page: &str) -> Option<Self> {
        let words = || page.split(|c: char| !c.is_ascii_alphanumeric() && c != '-');
        let account = words().find(|word| word.len() == 32 && word.chars().all(|c| c.is_ascii_hexdigit()))?;
        let name = words().find(|word| word.strip_prefix("dogear-").is_some_and(|end| end.len() == 10))?;
        Some(Self { account: account.into(), name: name.into() })
    }

    pub fn hidden(&self, text: &str) -> String {
        text.replace(&self.account, "…").replace(&self.name, "…")
    }
}

impl Cloudflare {
    pub fn update_at(&self, place: &Place) -> Result<Updated> {
        let path = format!("/accounts/{}/workers/scripts/{}", place.account, place.name);
        let there: Settings = match self.get(&format!("{path}/settings")) {
            Err(Refused::Mistake(it)) if NOT_THERE.contains(&it.code) => {
                return Err(Problem::said("There's no such server in the Cloudflare account."));
            }
            other => other?,
        };
        let (Some(was), Some(address)) = (there.text("VERSION"), there.text("ADDRESS")) else {
            return Err(Problem::said("That server isn't one that Dogear made."));
        };
        if is_newer(was, &version()) {
            return Ok(Updated::No);
        }
        let mut bindings: Vec<_> = GIVEN.iter().map(|name| json!({ "type": "inherit", "name": name })).collect();
        bindings.push(json!({ "type": "plain_text", "name": "VERSION", "text": version() }));
        // Strict: otherwise Cloudflare leaves out what isn't there, without a word.
        match self.put(&format!("{path}?bindings_inherit=strict"), json!({ "bindings": bindings })) {
            Err(Refused::Mistake(it)) if it.code == NOT_GIVEN => Err(Problem::said(
                "The new server needs something that only Dogear can give it. The old one stays until Dogear is updated.",
            )),
            other => Ok(other?),
        }?;
        answers(address)?;
        Ok(Updated::Yes)
    }
}

/// Without Dogear's secret, all there is to see is that it says no.
fn answers(address: &str) -> Result<()> {
    let (client, begun) = (client()?, Instant::now());
    loop {
        let said = client.post(format!("{address}/dogear/news")).send().map(|answer| answer.status());
        match said {
            Ok(StatusCode::UNAUTHORIZED) => return Ok(()),
            _ if begun.elapsed() < PATIENCE => thread::sleep(Duration::from_secs(3)),
            Ok(status) => return Err(Problem::said(format!("The new server is there, but it says {status}."))),
            Err(_) => return Err(Problem::said("The new server is there, but it doesn't answer.")),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_address_of_its_page_says_which_one_it_is() {
        let account = "0123456789abcdef0123456789abcdef";
        for page in [
            format!("https://dash.cloudflare.com/{account}/workers/services/view/dogear-abcde23456/production"),
            format!(" https://dash.cloudflare.com/{account}/workers/services/view/dogear-abcde23456?x=1\n"),
        ] {
            let place = Place::find(&page).unwrap();
            assert_eq!((place.account.as_str(), place.name.as_str()), (account, "dogear-abcde23456"));
            assert_eq!(place.hidden(&format!("No {account}, and no dogear-abcde23456")), "No …, and no …");
        }
        assert!(Place::find("https://dogear-abcde23456.someone.workers.dev").is_none());
        assert!(Place::find(&format!("https://dash.cloudflare.com/{account}/workers-and-pages")).is_none());
    }
}
