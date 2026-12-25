//! What can go wrong, in words that can be shown as they are.

use dogear_notes::error::Error;

#[derive(Debug, thiserror::Error)]
pub enum Problem {
    /// Nothing is wrong with what was asked. It's tried again later.
    #[error("Cloudflare can't be reached right now.")]
    Offline,
    /// Cloudflare doesn't take the key.
    #[error("Cloudflare doesn't take this key. Copy it again, all of it, or make a new one.")]
    Key,
    #[error("{0}")]
    Said(String),
    #[error(transparent)]
    Here(#[from] Error),
}

pub type Result<T> = std::result::Result<T, Problem>;

impl Problem {
    pub fn said(words: impl Into<String>) -> Self {
        Self::Said(words.into())
    }
}

impl From<reqwest::Error> for Problem {
    fn from(problem: reqwest::Error) -> Self {
        // Never with its address, which can be a link to a file.
        let problem = problem.without_url();
        if problem.is_connect() || problem.is_timeout() || problem.is_request() || problem.is_body() {
            Self::Offline
        } else {
            Self::said(format!("Cloudflare gave an answer that Dogear doesn't understand: {problem}"))
        }
    }
}

impl From<std::io::Error> for Problem {
    fn from(problem: std::io::Error) -> Self {
        Self::Here(problem.into())
    }
}
