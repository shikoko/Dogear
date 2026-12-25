//! Talking to the server in the person's Cloudflare account (cloud/src/index.ts, at /dogear).

use std::collections::HashMap;
use std::fs::File;
use std::io::copy;
use std::path::Path;
use std::sync::Once;
use std::time::Duration;

use dogear_notes::done::Done;
use reqwest::StatusCode;
use reqwest::blocking::{Body, Client};
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::{Problem, Result};

const PATIENCE: Duration = Duration::from_secs(30);

pub fn client() -> Result<Client> {
    static ENCRYPTION: Once = Once::new();
    #[expect(deprecated, reason = "the updater uses this one, and there can only be one")]
    ENCRYPTION.call_once(|| {
        let _ = rustls::crypto::ring::default_provider().install_default();
    });
    Ok(Client::builder().user_agent("Dogear").connect_timeout(PATIENCE).timeout(PATIENCE).build()?)
}

/// What an AI did there, and its number.
#[derive(Clone, Debug, Deserialize)]
pub struct Did {
    pub number: u64,
    pub did: Value,
}

impl Did {
    /// None if something about it is only known to a newer Dogear.
    pub fn done(&self) -> Option<Done> {
        let done: Done = serde_json::from_value(self.did.clone()).ok()?;
        has_all(&serde_json::to_value(&done).ok()?, &self.did).then_some(done)
    }
}

/// Whether everything with a name in the one is in the other too.
fn has_all(known: &Value, said: &Value) -> bool {
    match (known, said) {
        (Value::Object(known), Value::Object(said)) => {
            said.iter().all(|(name, it)| known.get(name).is_some_and(|known| has_all(known, it)))
        }
        (Value::Array(known), Value::Array(said)) => known.iter().zip(said).all(|(known, it)| has_all(known, it)),
        _ => true,
    }
}

/// Which AI was there last, and when.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct LastAsked {
    pub by: String,
    pub at: String,
}

#[derive(Clone, Debug, Deserialize)]
pub struct News {
    pub revision: u64,
    pub done: Vec<Did>,
    pub used: u64,
    pub most: u64,
    pub asked: Option<LastAsked>,
    /// Which server it is (version.rs).
    pub version: String,
}

/// Where to send a file, and the name it has there.
#[derive(Clone, Debug, Deserialize)]
pub struct Room {
    pub key: String,
    pub link: String,
}

/// One file that's different now. With only a stamp, the right one is there already.
#[derive(Clone, Debug, Default, Serialize)]
pub struct Change {
    pub path: String,
    pub stamp: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub text: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub key: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(untagged)]
pub enum Changed {
    Done {
        revision: u64,
    },
    /// An AI did something that Dogear doesn't know about yet, so nothing was changed.
    Behind {
        behind: bool,
    },
}

pub struct Server {
    client: Client,
    address: String,
    secret: String,
}

impl Server {
    pub fn new(address: &str, secret: &str) -> Result<Self> {
        Ok(Self { client: client()?, address: address.into(), secret: secret.into() })
    }

    fn ask<T: DeserializeOwned>(&self, what: &str, with: &impl Serialize) -> Result<T> {
        let address = format!("{}/dogear/{what}", self.address);
        let answer = self.client.post(address).bearer_auth(&self.secret).json(with).send()?;
        match answer.status() {
            StatusCode::OK => Ok(answer.json()?),
            // An address that's just been made, or a server that has a moment.
            status if status.is_server_error() || status == StatusCode::TOO_MANY_REQUESTS => Err(Problem::Offline),
            status => {
                let said: Value = answer.json().unwrap_or_default();
                Err(match said["problem"].as_str() {
                    Some(problem) => Problem::said(problem),
                    // It isn't there yet: then Cloudflare itself answers.
                    None if status == StatusCode::NOT_FOUND => Problem::Offline,
                    None => Problem::said(format!("The cloud copy's server said {status}.")),
                })
            }
        }
    }

    pub fn news(&self) -> Result<News> {
        self.ask("news", &json!({}))
    }

    /// The stamp of each file there, by its path.
    pub fn have(&self) -> Result<HashMap<String, String>> {
        self.ask("have", &json!({}))
    }

    /// None if they don't all fit.
    pub fn room(&self, sizes: &[u64]) -> Result<Option<Vec<Room>>> {
        self.ask("room", &json!({ "sizes": sizes }))
    }

    /// `after` is the number of the last thing an AI did that's done here too.
    pub fn change(&self, after: u64, set: &[Change], gone: &[String]) -> Result<Changed> {
        self.ask("change", &json!({ "after": after, "set": set, "gone": gone }))
    }

    /// Deletes everything there.
    pub fn empty(&self) -> Result<()> {
        #[derive(Deserialize)]
        struct Emptied {
            left: bool,
        }
        while self.ask::<Emptied>("empty", &json!({}))?.left {}
        Ok(())
    }

    /// Sends a file to where there's room for it. However long that takes, as long as it goes on.
    pub fn send(&self, room: &Room, size: u64, file: impl Into<Body>) -> Result<()> {
        let time = Duration::from_secs(60 + size / 20_000);
        let answer = self.client.put(&room.link).timeout(time).body(file).send()?;
        if answer.status().is_success() {
            return Ok(());
        }
        Err(Problem::said(format!("Cloudflare's storage didn't take a file ({}).", answer.status())))
    }

    /// Gets a file that an AI sent there. False if it's gone since.
    pub fn fetch(&self, name: &str, to: &Path) -> Result<bool> {
        #[derive(Deserialize)]
        struct There {
            link: String,
        }
        let Some(There { link }) = self.ask("sent", &json!({ "name": name }))? else { return Ok(false) };
        let mut answer = self.client.get(link).timeout(Duration::from_secs(600)).send()?;
        if !answer.status().is_success() {
            return Ok(false);
        }
        copy(&mut answer, &mut File::create(to)?).map_err(|_| Problem::Offline)?;
        Ok(true)
    }
}
