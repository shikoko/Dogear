//! The same tools in the cloud copy, for an agent that can't reach this computer. A server in the person's own
//! Cloudflare account runs them (cloud/ beside src-tauri), one message at a time, on a folder that's only there
//! meanwhile. The notes' words are in it. Their pictures and videos aren't, so an answer has a stand-in where the server
//! puts a link or a picture. What the AI did is given back too, for Dogear to do the same with the real notes (done.rs).

use std::collections::BTreeMap;
use std::fmt::Write;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use chrono::{DateTime, TimeDelta, Utc};
use rmcp::handler::server::wrapper::Parameters;
use rmcp::model::ContentBlock;
use rmcp::service::{RxJsonRpcMessage, TxJsonRpcMessage, serve_directly};
use rmcp::transport::Transport;
use rmcp::{RoleServer, tool, tool_router};
use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::inputs::{GetFiles, SendFiles};
use super::{Server, in_words};
use crate::done::Done;
use crate::error::{self, Error};
use crate::store::{Listed, Store, is_plain};
use crate::turns::lock;

/// The folder with what the AI sent, beside the notes'.
const SENT: &str = "sent";
const ENDINGS: [&str; 6] = ["png", "jpg", "jpeg", "webp", "mp4", "webm"];
/// The tools say so too (inputs.rs).
const LARGEST: u64 = 50 * 1024 * 1024;
const AT_ONCE: usize = 40;
/// How long the server has what the AI sent (cloud/src/links.ts).
const KEPT: TimeDelta = TimeDelta::hours(24);
/// The most of a file's own name that's in the name it gets.
const LONGEST: usize = 40;
const A_MEGABYTE: f64 = 1024.0 * 1024.0;

/// One message from an AI, and what the server knows.
#[derive(Debug, Deserialize)]
pub struct Question {
    pub message: Value,
    /// Two pieces of text that nobody can guess: what stand-ins begin with, and the names of files that are sent.
    pub code: String,
    pub fresh: String,
    /// The size of each file in the cloud copy, by its project, note and name.
    pub files: BTreeMap<String, u64>,
    /// The files in this message that got a link and haven't come, with when it stops working, in milliseconds.
    #[serde(default)]
    pub coming: BTreeMap<String, i64>,
}

#[derive(Debug, Serialize)]
pub struct Reply {
    /// None if the message isn't a question.
    pub answer: Option<Value>,
    pub wanted: Vec<Wanted>,
    pub done: Vec<Done>,
}

/// What the server puts in place of a stand-in. The stand-in has its number in this list.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(tag = "put", rename_all = "snake_case")]
pub enum Wanted {
    /// A link to download a file.
    Link { path: String },
    /// The picture itself.
    Picture { path: String },
    /// A link to send a file to, of exactly this size.
    Room { name: String, size: u64 },
}

pub(super) struct Cloud {
    code: String,
    fresh: String,
    files: BTreeMap<String, u64>,
    coming: BTreeMap<String, i64>,
    wanted: Mutex<Vec<Wanted>>,
    done: Mutex<Vec<Done>>,
}

/// The name a small picture has in the cloud copy, beside the full-size one.
pub fn small_name(picture: &str) -> String {
    format!("{picture}.small.jpg")
}

/// Answers one message.
pub fn answer(root: PathBuf, question: Question) -> error::Result<Reply> {
    let message = serde_json::from_value(question.message)?;
    let cloud = Arc::new(Cloud {
        code: question.code,
        fresh: question.fresh,
        files: question.files,
        coming: question.coming,
        wanted: Mutex::default(),
        done: Mutex::default(),
    });
    let answer = Arc::default();
    let one = One { message: Some(message), answer: Arc::clone(&answer) };
    let server = Server::in_the_cloud(Store::new(root), Arc::clone(&cloud));
    let stopped = |problem: String| Error::said(format!("The server stopped: {problem}"));
    let runtime = tokio::runtime::Builder::new_current_thread().enable_time().build()?;
    runtime
        .block_on(async { serve_directly(server, one, None).waiting().await })
        .map_err(|problem| stopped(problem.to_string()))?;
    let answer = lock(&answer).take().map(serde_json::to_value).transpose()?;
    Ok(Reply { answer, wanted: std::mem::take(&mut lock(&cloud.wanted)), done: std::mem::take(&mut lock(&cloud.done)) })
}

/// Gives the server its one message, and keeps the answer.
struct One {
    message: Option<RxJsonRpcMessage<RoleServer>>,
    answer: Arc<Mutex<Option<TxJsonRpcMessage<RoleServer>>>>,
}

impl Transport<RoleServer> for One {
    type Error = std::convert::Infallible;

    fn send(
        &mut self,
        item: TxJsonRpcMessage<RoleServer>,
    ) -> impl Future<Output = Result<(), Self::Error>> + Send + 'static {
        *lock(&self.answer) = Some(item);
        std::future::ready(Ok(()))
    }

    async fn receive(&mut self) -> Option<RxJsonRpcMessage<RoleServer>> {
        self.message.take()
    }

    async fn close(&mut self) -> Result<(), Self::Error> {
        Ok(())
    }
}

impl Cloud {
    fn stand_in(&self, wanted: Wanted) -> String {
        let mut all = lock(&self.wanted);
        all.push(wanted);
        format!("{}-{}-", self.code, all.len() - 1)
    }

    pub(super) fn did(&self, done: Done) {
        lock(&self.done).push(done);
    }

    /// The names of a note's files, without the small pictures, and how large they are.
    fn files_of<'a>(&'a self, listed: &Listed) -> impl Iterator<Item = (&'a str, u64)> {
        let folder = format!("{}/{}/", listed.project, listed.id);
        let small = small_name("");
        let files = self.files.iter().filter_map(move |(path, size)| Some((path.strip_prefix(&folder)?, *size)));
        files.filter(move |(name, _)| !name.ends_with(&small))
    }

    /// The line that stands where the note's folder is said on the person's computer.
    pub(super) fn files_in_words(&self, listed: &Listed) -> String {
        let files: Vec<_> = self.files_of(listed).map(|(name, size)| format!("{name} ({})", megabytes(size))).collect();
        match files.is_empty() {
            true => "Files: none are here yet.".into(),
            false => format!("Files for `get_files`: {}", files.join(", ")),
        }
    }

    pub(super) fn pictures(&self, listed: &Listed, names: Vec<String>) -> error::Result<Vec<ContentBlock>> {
        let mut shown = Vec::new();
        for name in names {
            let whole = format!("{}/{}/{name}", listed.project, listed.id);
            // The moments from the video are small as they are.
            let is_small = |path: &String| path.ends_with(".jpg") && self.files.contains_key(path);
            let path = [small_name(&whole), whole].into_iter().find(is_small).ok_or_else(|| {
                Error::said(format!(
                    "\"{name}\" can't be shown yet. If `get_files` has it, download it, or ask again in a minute."
                ))
            })?;
            shown.push(ContentBlock::text(format!("{name}:")));
            shown.push(ContentBlock::image(self.stand_in(Wanted::Picture { path }), "image/jpeg"));
        }
        Ok(shown)
    }

    fn links(&self, listed: &Listed, asked: &[String]) -> error::Result<String> {
        let mut files: Vec<_> = self.files_of(listed).collect();
        if let Some(missing) = asked.iter().find(|name| !files.iter().any(|(has, _)| has == name)) {
            return Err(Error::said(format!("There's no file \"{missing}\" here. {}", self.files_in_words(listed))));
        }
        files.retain(|(name, _)| asked.is_empty() || asked.iter().any(|it| it == name));
        if files.is_empty() {
            return Err(Error::said("This note has no files here yet."));
        }
        files.truncate(AT_ONCE);
        let mut words =
            "Download these within 15 minutes, for example with `curl -fo <name> \"<link>\"`:\n".to_string();
        for (name, size) in files {
            let path = format!("{}/{}/{name}", listed.project, listed.id);
            let _ = write!(words, "\n- `{name}` ({}): {}", megabytes(size), self.stand_in(Wanted::Link { path }));
        }
        Ok(words)
    }

    fn rooms(&self, asked: &SendFiles) -> error::Result<String> {
        if asked.files.is_empty() || asked.files.len() > AT_ONCE {
            return Err(Error::said(format!("Send 1 to {AT_ONCE} files at once.")));
        }
        let mut words = format!(
            "Send each file as it is, within 15 minutes. Then give the name after \"as\" to `ready_to_check`, for every note \
             it's about. The files stay here until {} UTC.\n",
            (Utc::now() + KEPT).format("%Y-%m-%d %H:%M")
        );
        for (number, file) in asked.files.iter().enumerate() {
            let ending = Path::new(file.name.trim()).extension().and_then(|ending| ending.to_str()).unwrap_or_default();
            let ending = ending.to_lowercase();
            if !ENDINGS.contains(&ending.as_str()) {
                return Err(Error::said(format!("\"{}\" isn't a PNG, JPEG, WebP, MP4 or WebM file.", file.name)));
            }
            if file.size == 0 || file.size > LARGEST {
                let most = megabytes(LARGEST);
                return Err(Error::said(format!("\"{}\" has to have something in it, and {most} at most.", file.name)));
            }
            let name = format!("{}-{number}{}.{ending}", self.fresh, short(file.name.trim()));
            let link = self.stand_in(Wanted::Room { name: name.clone(), size: file.size });
            let _ = write!(words, "\n- {} as `{name}`: `curl -fT <the file> \"{link}\"`", file.name.trim());
        }
        Ok(words)
    }
}

/// What a file is called, in a way that fits in a link and in a note's answer: "-the-well". The AI knows it by that.
fn short(name: &str) -> String {
    let stem = Path::new(name).file_stem().and_then(|stem| stem.to_str()).unwrap_or_default().to_lowercase();
    let words: Vec<_> =
        stem.split(|letter: char| !letter.is_ascii_alphanumeric()).filter(|it| !it.is_empty()).collect();
    let words: String = words.join("-").chars().take(LONGEST).collect();
    if words.is_empty() { words } else { format!("-{}", words.trim_end_matches('-')) }
}

/// Why a file that an answer names isn't there.
fn missing(name: &str, until: Option<i64>) -> String {
    let Some(until) = until.and_then(DateTime::from_timestamp_millis) else {
        return format!(
            "There's no file called \"{name}\" here. Give the name that `send_files` gave after \"as\". What you send stays for \
             a day, or until the notes that have it are fixed. After that, send it again."
        );
    };
    let at = until.format("%H:%M");
    if Utc::now() < until {
        format!(
            "\"{name}\" hasn't come yet. Send it with its link, which works until {at} UTC, and only for a file of exactly \
             the size you said. Then give this note again."
        )
    } else {
        format!("\"{name}\" never came, and its link stopped working at {at} UTC. Get a new one with `send_files`.")
    }
}

fn megabytes(size: u64) -> String {
    let size = size as f64 / A_MEGABYTE;
    if size < 0.1 { "under 0.1 MB".into() } else { format!("{size:.1} MB") }
}

#[tool_router(router = cloud_tools, vis = "pub(super)")]
impl Server {
    /// Gives links to download a Dogear note's files: its full-size pictures, its video, the moments from that as
    /// pictures, and the end of the app's log. `read_note` says which there are. The links work for 15 minutes.
    #[tool(annotations(title = "Download a note's files", read_only_hint = true, open_world_hint = false))]
    fn get_files(&self, Parameters(asked): Parameters<GetFiles>) -> Result<String, String> {
        in_words(self.links(&asked))
    }

    /// Gives links to send pictures and videos of your fixes to, one for each file, before you call `ready_to_check`
    /// with them. The links work for 15 minutes, for a file of exactly the size you say. What you sent stays for a day,
    /// and any number of notes can have it, so send each file once. One call of `ready_to_check` can have 300 files.
    #[tool(annotations(
        title = "Send pictures and videos of a fix",
        read_only_hint = false,
        destructive_hint = false,
        idempotent_hint = false,
        open_world_hint = false
    ))]
    fn send_files(&self, Parameters(asked): Parameters<SendFiles>) -> Result<String, String> {
        in_words(self.cloud().and_then(|cloud| cloud.rooms(&asked)))
    }
}

impl Server {
    fn cloud(&self) -> error::Result<&Cloud> {
        self.cloud.as_deref().ok_or_else(|| Error::said("That's only for the cloud copy."))
    }

    fn links(&self, asked: &GetFiles) -> error::Result<String> {
        let (project, id) = self.find(&asked.note)?;
        self.cloud()?.links(&self.store.one(&project, &id)?, &asked.files)
    }

    /// Remembers what was done, if it has to be done again on the person's computer.
    pub(super) fn did(&self, done: impl FnOnce() -> Done) {
        if let Some(cloud) = &self.cloud {
            cloud.did(done());
        }
    }

    /// Where a picture or a video of a fix is. In the cloud copy the AI only has the name of what it sent.
    pub(super) fn after(&self, named: &str) -> error::Result<String> {
        let Some(cloud) = self.cloud.as_ref().filter(|_| !named.trim().is_empty()) else { return Ok(named.into()) };
        let name = named.trim().trim_matches(['`', '"']);
        let path = self.sent().join(name);
        if !is_plain(name) || !path.is_file() {
            return Err(Error::said(missing(name, cloud.coming.get(name).copied())));
        }
        Ok(path.display().to_string())
    }

    /// What's wrong with a file, with the name the AI knows it by.
    pub(super) fn by_name(&self, problem: Error) -> Error {
        match problem {
            Error::Said(words) if self.cloud.is_some() => {
                Error::said(words.replace(&self.sent().join("").display().to_string(), ""))
            }
            other => other,
        }
    }

    fn sent(&self) -> PathBuf {
        self.store.root().with_file_name(SENT)
    }
}

#[cfg(test)]
#[path = "cloud_tests.rs"]
mod tests;
