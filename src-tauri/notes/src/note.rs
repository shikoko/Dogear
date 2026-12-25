//! A note, as it's kept in its folder's `note.json`.

use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Map, Value};

use crate::marks::Mark;

/// Where a note is on its way to being fixed.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Status {
    /// Written down, and nobody's on it yet.
    #[default]
    New,
    /// Given to Claude.
    Claude,
    /// Claude says it's fixed: look at it yourself.
    Check,
    Fixed,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Note {
    /// What you said, in your words.
    pub text: String,
    /// What you added later, the oldest first.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub added: Vec<Added>,
    /// You changed it after Claude got it, and Claude hasn't read that yet.
    #[serde(skip_serializing_if = "is_false", deserialize_with = "yes")]
    pub unread: bool,
    pub status: Status,
    /// What it's about: one of the kinds there are, and a part of the app (labels.rs). Empty until an AI has looked.
    #[serde(skip_serializing_if = "String::is_empty", deserialize_with = "text")]
    pub kind: String,
    #[serde(skip_serializing_if = "String::is_empty", deserialize_with = "text")]
    pub part: String,
    /// You chose them yourself.
    #[serde(skip_serializing_if = "is_false", deserialize_with = "yes")]
    pub your_labels: bool,
    /// What was changed to fix it, in Claude's words.
    pub fix: String,
    /// The git branch the fix is on.
    #[serde(skip_serializing_if = "String::is_empty")]
    pub fix_branch: String,
    /// What to do before the fix shows, in order: "Pull", "Build".
    #[serde(skip_serializing_if = "Vec::is_empty", deserialize_with = "one_or_more")]
    pub fix_steps: Vec<String>,
    /// The app's first version with the fix, in the app's own words.
    #[serde(skip_serializing_if = "String::is_empty", deserialize_with = "text")]
    pub fix_version: String,
    /// Claude's picture of it fixed, from the running app: a file in the note's folder.
    #[serde(skip_serializing_if = "String::is_empty")]
    pub fix_picture: String,
    /// The same, as a video.
    #[serde(skip_serializing_if = "String::is_empty")]
    pub fix_video: String,
    /// They show the fix in a preview, not in the running app.
    #[serde(skip_serializing_if = "is_false", deserialize_with = "yes")]
    pub fix_is_preview: bool,
    /// Why there's no video of the fix, or no picture, in Claude's words.
    #[serde(skip_serializing_if = "String::is_empty")]
    pub why_no_after: String,
    /// Claude was asked for a video of the fix. Dogear didn't always ask.
    #[serde(skip_serializing_if = "is_false")]
    pub asked_for_video: bool,
    /// When you marked it fixed, with the time zone.
    #[serde(skip_serializing_if = "String::is_empty")]
    pub fixed_at: String,
    /// Where it went and when, the oldest first (moves.rs). Older notes don't have it all.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub moved: Vec<Moved>,
    /// The fixes that didn't do it, the oldest first.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub still_wrong: Vec<Again>,
    /// The program's file name, like "tributary.exe".
    pub app: String,
    /// The window's title.
    pub window: String,
    /// When the shortcut was pressed, with the time zone.
    pub at: String,
    /// File names in the note's folder. Empty until they're made, or if they couldn't be.
    pub picture: String,
    /// What you drew on it, and the picture with that on it.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub marks: Vec<Mark>,
    #[serde(skip_serializing_if = "String::is_empty")]
    pub marked_picture: String,
    /// The picture again, small, for the list of notes: the full-size one can be very big.
    #[serde(skip_serializing_if = "String::is_empty")]
    pub thumbnail: String,
    pub clip: String,
    pub frames: Vec<String>,
    /// How much of the clip comes before the shortcut, and how much after.
    pub clip_seconds: f64,
    pub clip_seconds_after: f64,
    /// What the app said about itself (told.rs): the branch it was on, the end of its log, and
    /// where you were in it.
    #[serde(skip_serializing_if = "String::is_empty")]
    pub branch: String,
    #[serde(skip_serializing_if = "String::is_empty")]
    pub log: String,
    #[serde(skip_serializing_if = "Map::is_empty")]
    pub place: Map<String, Value>,
    /// The test plan you were on when you made it, by its file's name without the ending, and the step's key (plans.rs).
    #[serde(skip_serializing_if = "String::is_empty")]
    pub plan: String,
    #[serde(skip_serializing_if = "String::is_empty")]
    pub step: String,
    /// Why the picture or the clip is missing, if it is.
    pub problem: String,
    /// Anything else in the file (added by hand, or by a later version) is left as it is.
    #[serde(flatten)]
    pub extra: Map<String, Value>,
}

/// The note went to Claude, came back, or was marked fixed.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Moved {
    pub to: Status,
    /// When, with the time zone.
    pub at: String,
}

/// Something you added to a note after you made it.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Added {
    pub text: String,
    /// When, with the time zone.
    pub at: String,
    /// How many fixes hadn't done it by then.
    pub tries: usize,
}

/// A fix that didn't do it, and what you said about it.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Again {
    pub fix: String,
    #[serde(skip_serializing_if = "String::is_empty")]
    pub fix_branch: String,
    #[serde(skip_serializing_if = "Vec::is_empty", deserialize_with = "one_or_more")]
    pub fix_steps: Vec<String>,
    #[serde(skip_serializing_if = "String::is_empty", deserialize_with = "text")]
    pub fix_version: String,
    #[serde(skip_serializing_if = "String::is_empty")]
    pub fix_picture: String,
    #[serde(skip_serializing_if = "String::is_empty")]
    pub fix_video: String,
    #[serde(skip_serializing_if = "is_false", deserialize_with = "yes")]
    pub fix_is_preview: bool,
    #[serde(skip_serializing_if = "String::is_empty")]
    pub why_no_after: String,
    pub text: String,
    /// How it looked then, if you said it while testing a plan: files in the note's folder.
    #[serde(skip_serializing_if = "String::is_empty")]
    pub picture: String,
    #[serde(skip_serializing_if = "String::is_empty")]
    pub clip: String,
}

#[expect(clippy::trivially_copy_pass_by_ref, reason = "serde gives a reference")]
fn is_false(it: &bool) -> bool {
    !it
}

/// Claude writes this by hand: anything else than `true` mustn't make the note unreadable.
fn yes<'de, D: Deserializer<'de>>(from: D) -> Result<bool, D::Error> {
    let written = Value::deserialize(from)?;
    Ok(written == true || written.as_str().is_some_and(|word| word.eq_ignore_ascii_case("true")))
}

/// Claude writes this by hand: a version can look like a number, and anything else is left out.
fn text<'de, D: Deserializer<'de>>(from: D) -> Result<String, D::Error> {
    Ok(words(Some(&Value::deserialize(from)?)))
}

/// Text or a number, as one line.
pub(crate) fn words(value: Option<&Value>) -> String {
    let said = match value {
        Some(Value::String(said)) => said.clone(),
        Some(Value::Number(number)) => number.to_string(),
        _ => String::new(),
    };
    said.trim().lines().next().unwrap_or_default().trim().to_string()
}

/// The version of the app that's running, if it says one: text in the app's own words.
pub fn version_of(place: &Map<String, Value>) -> String {
    words(place.get("version"))
}

/// Claude writes this by hand: one step that isn't in a list mustn't make the note unreadable.
fn one_or_more<'de, D: Deserializer<'de>>(from: D) -> Result<Vec<String>, D::Error> {
    #[derive(Deserialize)]
    #[serde(untagged)]
    enum Steps {
        More(Vec<String>),
        One(String),
        Other(serde::de::IgnoredAny),
    }
    Ok(match Steps::deserialize(from)? {
        Steps::More(steps) => steps,
        Steps::One(step) => vec![step],
        Steps::Other(_) => Vec::new(),
    })
}

impl Note {
    /// An AI has looked at it, or you chose.
    pub fn has_labels(&self) -> bool {
        !self.kind.is_empty() || !self.part.is_empty()
    }

    /// It was made with a video, so the fix should be shown in one.
    pub fn wants_video(&self) -> bool {
        self.clip_seconds > 0.0
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_file_with_only_some_of_it_still_reads() {
        let note: Note = serde_json::from_str(r#"{ "text": "Hi", "status": "check" }"#).unwrap();
        assert_eq!((note.text.as_str(), note.status), ("Hi", Status::Check));
    }

    #[test]
    fn what_it_doesnt_know_is_kept() {
        let note: Note = serde_json::from_str(r#"{ "text": "Hi", "position": [1, 2] }"#).unwrap();
        assert!(serde_json::to_string(&note).unwrap().contains(r#""position":[1,2]"#));
    }

    #[test]
    fn steps_read_however_claude_wrote_them() {
        let steps = |written: &str| {
            let note: Note = serde_json::from_str(&format!(r#"{{ "text": "Hi", "fixSteps": {written} }}"#)).unwrap();
            note.fix_steps
        };
        assert_eq!(steps(r#"["Pull", "Build"]"#), ["Pull", "Build"]);
        assert_eq!(steps(r#""Pull""#), ["Pull"]);
        assert!(steps("null").is_empty() && steps("7").is_empty());
    }

    #[test]
    fn a_fixs_version_reads_however_claude_wrote_it() {
        let version = |written: &str| {
            let note: Note = serde_json::from_str(&format!(r#"{{ "text": "Hi", "fixVersion": {written} }}"#)).unwrap();
            note.fix_version
        };
        assert_eq!([version(r#"" 1.5 ""#), version("1.5"), version("null"), version("[1]")], ["1.5", "1.5", "", ""]);
    }

    #[test]
    fn a_preview_reads_however_claude_wrote_it() {
        let preview = |written: &str| {
            let note: Note =
                serde_json::from_str(&format!(r#"{{ "text": "Hi", "fixIsPreview": {written} }}"#)).unwrap();
            note.fix_is_preview
        };
        assert!(preview("true") && preview(r#""true""#));
        assert!(!preview("false") && !preview("null") && !preview(r#""no""#));
    }
}
