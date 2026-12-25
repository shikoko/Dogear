//! Puts the server in the person's own Cloudflare account, with a key they made there, brings it up to date, and takes it
//! away again. Everything it makes has the same name, and is within what Cloudflare gives for free.

use reqwest::Method;
use reqwest::blocking::multipart::{Form, Part};
use reqwest::blocking::{Client, RequestBuilder};
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::key;
use crate::server::{Server, client};
use crate::{Problem, Result};

/// The server, as `npm run cloud:build` made it. Empty in a Dogear that was built without it.
const SERVER: &str = include_str!(concat!(env!("OUT_DIR"), "/server.js"));
const TOOLS: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/dogear.wasm"));

const API: &str = "https://api.cloudflare.com/client/v4";
/// What Cloudflare says when something isn't there, and when R2 isn't turned on.
const NOT_THERE: [i64; 3] = [10006, 10007, 10013];
const NO_STORAGE: i64 = 10042;
const CLASS: &str = "Box";

/// Where the page to make a key is, with everything chosen that it has to be allowed to do.
pub fn page_for_a_key() -> String {
    let may = json!([
        { "key": "workers_scripts", "type": "edit" },
        { "key": "workers_r2", "type": "edit" },
        { "key": "workers_kv_storage", "type": "edit" },
        { "key": "account_settings", "type": "read" }
    ]);
    let may: String = may
        .to_string()
        .bytes()
        .map(|byte| match byte {
            b'a'..=b'z' | b'0'..=b'9' | b'_' => char::from(byte).to_string(),
            _ => format!("%{byte:02X}"),
        })
        .collect();
    format!(
        "https://dash.cloudflare.com/profile/api-tokens?permissionGroupKeys={may}&accountId=*&zoneId=all&name=Dogear"
    )
}

/// What was made, for the settings. There's nothing secret in it.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Made {
    /// The server's and the storage's.
    pub name: String,
    pub address: String,
    account: String,
    /// Where the server keeps who's signed in.
    sign_ins: String,
}

/// What only the person may know. Windows keeps it.
#[derive(Clone, Serialize, Deserialize)]
pub struct Secrets {
    key: String,
    key_id: String,
    /// What Dogear shows its server.
    pub secret: String,
    /// What the person types to let an AI in.
    pub code: String,
}

/// Which server this Dogear has. An older one is replaced.
pub fn version() -> String {
    key::hash(&[SERVER.as_bytes(), TOOLS].concat())[..12].into()
}

pub fn can_set_up() -> bool {
    !SERVER.is_empty() && !TOOLS.is_empty()
}

pub struct Cloudflare {
    client: Client,
    api: String,
    key: String,
}

#[derive(Deserialize)]
struct Answer {
    success: bool,
    #[serde(default)]
    errors: Vec<Mistake>,
    #[serde(default)]
    result: Value,
}

#[derive(Debug, Deserialize)]
struct Mistake {
    code: i64,
    message: String,
}

enum Refused {
    /// By Cloudflare's own number for it.
    Mistake(Mistake),
    Problem(Problem),
}

impl From<Refused> for Problem {
    fn from(refused: Refused) -> Self {
        match refused {
            Refused::Problem(problem) => problem,
            Refused::Mistake(it) if it.code == NO_STORAGE => {
                Self::said("R2, the storage, isn't turned on in your Cloudflare account yet. Turn it on there first.")
            }
            Refused::Mistake(it) => Self::said(format!("Cloudflare said no: {} ({})", it.message, it.code)),
        }
    }
}

impl From<Problem> for Refused {
    fn from(problem: Problem) -> Self {
        Self::Problem(problem)
    }
}

impl From<reqwest::Error> for Refused {
    fn from(problem: reqwest::Error) -> Self {
        Self::Problem(problem.into())
    }
}

impl Cloudflare {
    pub fn new(key: &str) -> Result<Self> {
        // The test of the real app has a stand-in (tools/desktop). No Dogear that's given out looks at this.
        let other = if cfg!(debug_assertions) {
            std::env::var("DOGEAR_CLOUDFLARE").ok().filter(|it| !it.is_empty())
        } else {
            None
        };
        Self::at(other.as_deref().unwrap_or(API), key)
    }

    /// For trying it with a stand-in (cloud/tests/cloudflare.ts), which also has the servers that are put there.
    pub fn at(api: &str, key: &str) -> Result<Self> {
        let key = key.trim().to_string();
        // It goes in a header, which only takes plain text.
        if key.is_empty() || !key.chars().all(|c| c.is_ascii_graphic()) {
            return Err(Problem::Key);
        }
        Ok(Self { client: client()?, api: api.into(), key })
    }

    fn ask<T: DeserializeOwned>(
        &self,
        method: Method,
        path: &str,
        with: impl FnOnce(RequestBuilder) -> RequestBuilder,
    ) -> std::result::Result<T, Refused> {
        let request = self.client.request(method, format!("{}{path}", self.api)).bearer_auth(&self.key);
        let answer = with(request).send()?;
        let status = answer.status();
        if status.is_server_error() {
            return Err(Problem::Offline.into());
        }
        let Ok(mut answer) = answer.json::<Answer>() else {
            return Err(Problem::said(format!("Cloudflare said {status}, and nothing else.")).into());
        };
        if !answer.success {
            if matches!(status.as_u16(), 401 | 403) && answer.errors.iter().all(|it| it.code != NO_STORAGE) {
                return Err(Problem::Key.into());
            }
            let mistake = answer.errors.drain(..).next();
            return Err(Refused::Mistake(mistake.unwrap_or(Mistake { code: 0, message: status.to_string() })));
        }
        serde_json::from_value(answer.result)
            .map_err(|_| Problem::said("Cloudflare gave an answer that Dogear doesn't understand.").into())
    }

    fn get<T: DeserializeOwned>(&self, path: &str) -> std::result::Result<T, Refused> {
        self.ask(Method::GET, path, |request| request)
    }

    fn make(&self, method: Method, path: &str, with: &Value) -> std::result::Result<Value, Refused> {
        self.ask(method, path, |request| request.json(with))
    }

    /// If it's gone already, that's fine too.
    fn delete(&self, path: &str) -> Result<()> {
        match self.ask::<Value>(Method::DELETE, path, |request| request) {
            Err(Refused::Mistake(it)) if NOT_THERE.contains(&it.code) => Ok(()),
            other => Ok(other.map(drop)?),
        }
    }

    /// Sets everything up. `say` hears what it's at. If something goes wrong, what was made is deleted again.
    pub fn set_up(&self, say: &mut dyn FnMut(&str)) -> Result<(Made, Secrets)> {
        #[derive(Deserialize)]
        struct WithId {
            id: String,
        }
        if !can_set_up() {
            return Err(Problem::said("This Dogear was built without the cloud copy's server."));
        }
        say("Looking at the key");
        let WithId { id: key_id } = self.get("/user/tokens/verify")?;
        let accounts: Vec<WithId> = self.get("/accounts")?;
        let mut why = Problem::said("This key isn't for any account. Make a new one with the button above.");
        let mut usable = None;
        for WithId { id } in accounts {
            match self.get::<Value>(&format!("/accounts/{id}/r2/buckets")) {
                Ok(_) => usable = usable.or(Some(id)),
                Err(problem) => why = problem.into(),
            }
        }
        let account = usable.ok_or(why)?;
        let secrets = Secrets { key: self.key.clone(), key_id, secret: key::secret()?, code: key::code()? };
        let mut made = Made { name: format!("dogear-{}", key::ending()?), account, ..Made::default() };
        let finished = self.make_all(&mut made, &secrets, say);
        if finished.is_err() {
            let _ = self.take_away(&made);
        }
        finished.map(|()| (made, secrets))
    }

    fn make_all(&self, made: &mut Made, secrets: &Secrets, say: &mut dyn FnMut(&str)) -> Result<()> {
        let account = format!("/accounts/{}", made.account);
        say("Making the storage");
        self.make(Method::POST, &format!("{account}/r2/buckets"), &json!({ "name": made.name }))?;
        let sign_ins =
            self.make(Method::POST, &format!("{account}/storage/kv/namespaces"), &json!({ "title": made.name }))?;
        made.sign_ins = sign_ins["id"].as_str().unwrap_or_default().into();
        say("Putting the server there");
        // Every account has one name, that the addresses of all of its servers end with.
        let own = match self.get::<Value>(&format!("{account}/workers/subdomain")) {
            Err(Refused::Mistake(it)) if NOT_THERE.contains(&it.code) => {
                let name = json!({ "subdomain": format!("notes-{}", key::ending()?) });
                self.make(Method::PUT, &format!("{account}/workers/subdomain"), &name)?
            }
            other => other?,
        };
        let Some(own) = own["subdomain"].as_str() else {
            return Err(Problem::said("Your Cloudflare account has no name for servers yet. Open Workers there once."));
        };
        made.address = if self.api == API {
            format!("https://{}.{own}.workers.dev", made.name)
        } else {
            format!("{}/{}.{own}", self.api, made.name)
        };
        self.upload(made, secrets, true)?;
        let shown = json!({ "enabled": true, "previews_enabled": false });
        self.make(Method::POST, &format!("{account}/workers/scripts/{}/subdomain", made.name), &shown)?;
        Ok(())
    }

    /// Puts this Dogear's server in place of the one that's there.
    pub fn update(&self, made: &Made, secrets: &Secrets) -> Result<()> {
        self.upload(made, secrets, false)
    }

    fn upload(&self, made: &Made, secrets: &Secrets, is_new: bool) -> Result<()> {
        let text = |name: &str, text: &str| json!({ "type": "plain_text", "name": name, "text": text });
        let mut about = json!({
            "main_module": "server.js",
            "compatibility_date": "2026-12-01",
            "compatibility_flags": ["global_fetch_strictly_public"],
            "bindings": [
                { "type": "durable_object_namespace", "name": "BOX", "class_name": CLASS },
                { "type": "r2_bucket", "name": "FILES", "bucket_name": made.name },
                { "type": "kv_namespace", "name": "OAUTH_KV", "namespace_id": made.sign_ins },
                text("ADDRESS", &made.address),
                text("FILES_AT", &format!("https://{}.r2.cloudflarestorage.com/{}", made.account, made.name)),
                text("FILES_ID", &secrets.key_id),
                // As Cloudflare says to make one from a key.
                { "type": "secret_text", "name": "FILES_SECRET", "text": key::hash(secrets.key.as_bytes()) },
                text("DOGEAR_HASH", &key::hash(secrets.secret.as_bytes())),
                text("CODE_HASH", &key::hash_of_code(&secrets.code)),
                text("VERSION", &version()),
            ]
        });
        if is_new {
            about["migrations"] = json!({ "new_tag": "v1", "steps": [{ "new_sqlite_classes": [CLASS] }] });
        }
        let part = |bytes: Vec<u8>, name: &'static str, kind: &str| Part::bytes(bytes).file_name(name).mime_str(kind);
        let form = Form::new()
            // Otherwise a name with a slash is written in a way that few servers know.
            .percent_encode_noop()
            .part("metadata", Part::text(about.to_string()).mime_str("application/json")?)
            .part("server.js", part(SERVER.into(), "server.js", "application/javascript+module")?)
            .part("./dogear.wasm", part(TOOLS.to_vec(), "./dogear.wasm", "application/wasm")?);
        let path = format!("/accounts/{}/workers/scripts/{}", made.account, made.name);
        let time = std::time::Duration::from_secs(180);
        self.ask::<Value>(Method::PUT, &path, |request| request.timeout(time).multipart(form))?;
        Ok(())
    }

    /// False if the server was deleted at Cloudflare.
    pub fn is_there(&self, made: &Made) -> Result<bool> {
        match self.get::<Value>(&format!("/accounts/{}/workers/scripts/{}/subdomain", made.account, made.name)) {
            Err(Refused::Mistake(it)) if NOT_THERE.contains(&it.code) => Ok(false),
            other => Ok(other.map(|_| true)?),
        }
    }

    /// Deletes everything that was made. The storage has to be empty. If one thing doesn't work, the rest is deleted still.
    pub fn take_away(&self, made: &Made) -> Result<()> {
        let account = format!("/accounts/{}", made.account);
        let mut all = vec![format!("workers/scripts/{}?force=true", made.name), format!("r2/buckets/{}", made.name)];
        if !made.sign_ins.is_empty() {
            all.push(format!("storage/kv/namespaces/{}", made.sign_ins));
        }
        let went: Vec<_> = all.into_iter().map(|it| self.delete(&format!("{account}/{it}"))).collect();
        went.into_iter().collect()
    }
}

impl Secrets {
    pub fn cloudflare(&self) -> Result<Cloudflare> {
        Cloudflare::new(&self.key)
    }

    pub fn server(&self, made: &Made) -> Result<Server> {
        Server::new(&made.address, &self.secret)
    }
}
