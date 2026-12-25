//! What each tool takes. The words here are what an AI reads about it, so they say all it needs.

use rmcp::schemars;
use serde::Deserialize;

use crate::labels::KINDS;
use crate::note::Status;
use crate::plan_change::Change;

/// Which notes to show.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Deserialize, schemars::JsonSchema)]
#[serde(rename_all = "snake_case")]
#[schemars(crate = "rmcp::schemars", inline)]
pub enum Show {
    #[default]
    ToDo,
    ToCheck,
    Fixed,
    All,
}

impl Show {
    pub fn has(self, status: Status) -> bool {
        match self {
            Self::ToDo => matches!(status, Status::New | Status::Claude),
            Self::ToCheck => status == Status::Check,
            Self::Fixed => status == Status::Fixed,
            Self::All => true,
        }
    }
}

/// What kind of thing a note is about (labels.rs).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize, schemars::JsonSchema)]
#[serde(rename_all = "snake_case")]
#[schemars(crate = "rmcp::schemars", inline)]
pub enum Kind {
    Look,
    Movement,
    Behaviour,
    Speed,
    Crash,
    Sound,
    Text,
    Idea,
}

impl Kind {
    /// As it's kept in the note.
    pub fn name(self) -> &'static str {
        KINDS[self as usize]
    }
}

#[derive(Debug, Default, Deserialize, schemars::JsonSchema)]
#[serde(default)]
#[schemars(crate = "rmcp::schemars")]
pub struct ListNotes {
    /// Only this project's notes, by its name in Dogear. Leave it out for every project.
    pub project: Option<String>,
    /// `to_do`, unless you ask for others: new ones, ones you have, and ones that came back as still
    /// wrong. `to_check`: waiting for the person to check your fix.
    pub show: Show,
    /// Only notes of this kind.
    pub kind: Option<Kind>,
    /// Only notes about this part of the app, as the notes have it.
    pub part: Option<String>,
    /// How many to pass over, to see older ones.
    pub skip: usize,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
pub struct ReadNote {
    /// The note's name as `list_notes` gives it, or the path of its folder or its `note.md`.
    pub note: String,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
pub struct LabelNotes {
    /// All the notes to label, once each.
    pub notes: Vec<Label>,
    /// Parts to add to the project's own, only for what none of them covers.
    #[serde(default)]
    pub new_parts: Vec<String>,
}

/// One note, and what it's about.
#[derive(Debug, Deserialize, schemars::JsonSchema)]
#[schemars(crate = "rmcp::schemars", inline)]
pub struct Label {
    /// The note's name as `list_notes` gives it, or the path of its folder or its `note.md`.
    pub note: String,
    pub kind: Kind,
    /// Which part of the app it's about, by its name in the project.
    pub part: String,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
pub struct SeePictures {
    /// The note's name as `list_notes` gives it, or the path of its folder or its `note.md`.
    pub note: String,
    /// Up to 8 of the picture names that `read_note` gives. Leave it out for the note's main picture.
    #[serde(default)]
    pub pictures: Vec<String>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
pub struct GetFiles {
    /// The note's name as `list_notes` gives it, or the path that `read_results` gives.
    pub note: String,
    /// The names of the files, as `read_note` gives them. Leave it out for all of them.
    #[serde(default)]
    pub files: Vec<String>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
pub struct SendFiles {
    /// Every picture and video you want to send, once each.
    pub files: Vec<FileToSend>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
#[schemars(crate = "rmcp::schemars", inline)]
pub struct FileToSend {
    /// Its name, with the ending: `.png`, `.jpg`, `.webp`, `.mp4` or `.webm`.
    pub name: String,
    /// Its exact size in bytes, as `wc -c` says it. 50 MB at most.
    pub size: u64,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
pub struct SendPlan {
    /// The project's name in Dogear, as `list_notes` gives it before the note's own name.
    pub project: String,
    /// The whole plan, in Markdown, as this tool's description says. If you split a round of testing into several plans, say
    /// in each title which part it is, like `# Rainy evenings, part 2 of 5`: they're tested in that order, and can have the
    /// same branch.
    ///
    /// Never write "only if the build fails" or "if it isn't 12, tell me" in a step's words, because they'd have to tick it
    /// either way. End the step before it with `Ask:` and a question that Yes or No answers, like `Ask: Did it get to the
    /// end?`. Then start each step that depends on it with `If yes:` or `If no:`, like `- If no: Stop: Tell me what it says`.
    /// They belong to the last step before them that asks, in the same section, and only the ones for the person's answer
    /// are theirs to do.
    ///
    /// Whenever they have to commit something, give that a step with `Commit:` and the branch's name under it. `Files:` can
    /// say what goes in, in a few words, and `Message:` the commit's message.
    ///
    /// They never have to type or see where a command goes. Write each place on a `There:` line of its own, under the step or
    /// under the `Do:` that it's for, in the order they go: ``There: `go 120 40 8` ``, or ``There: `go baker` `` if the app
    /// knows names. Take coordinates as the app gives them in `goThere`, which is in a note's `place`. Each gets the button Go
    /// there, and a step can have several. A step with a `[note: …]` goes to where they made that note, and needs none.
    pub plan: String,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
pub struct ReadResults {
    /// The project's name in Dogear, as `list_notes` gives it before the note's own name.
    pub project: String,
    /// The plan's name, as `send_plan` gives it. Leave it out for the newest.
    #[serde(default)]
    pub plan: String,
    /// Gives the ids of the plan's steps instead of its whole text. That's enough for `change_plan`.
    #[serde(default)]
    pub without_text: bool,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
pub struct ChangePlan {
    /// The project's name in Dogear, as `list_notes` gives it before the note's own name.
    pub project: String,
    /// The plan's name, as `send_plan` gives it.
    pub plan: String,
    /// All the changes, in the order to make them.
    pub changes: Vec<Change>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
#[schemars(crate = "rmcp::schemars")]
pub struct ReadyToCheck {
    /// Every note that's fixed, once each. Give all you have in one call, unless they're on another branch.
    pub notes: Vec<FixedNote>,
    /// The git branch the fixes are on, if there is one.
    #[serde(default)]
    pub branch: String,
    /// What the person has to do before the fixes show, in order, in a few words each, like "Pull",
    /// "Build", "Restart the game". Write the same step the same way every time, as fixes on the same
    /// branch are checked together. Leave it out if there's nothing to do.
    #[serde(default)]
    pub steps: Vec<String>,
    /// The app's first version that has the fixes, written the way the app writes it, so that the person
    /// knows when to look. Only if the app has version numbers, and you know it.
    #[serde(default)]
    pub version: String,
}

/// One note, and what was done about it.
#[derive(Debug, Deserialize, schemars::JsonSchema)]
#[schemars(crate = "rmcp::schemars", inline)]
pub struct FixedNote {
    /// The note's name as `list_notes` gives it, or the path of its folder or its `note.md`.
    pub note: String,
    /// What changed, in a sentence or two of plain words, for the person who wrote the note.
    pub fix: String,
    /// The full path of a video of the fix: H.264 in yuv420p as MP4, or VP9 as WebM. Dogear copies it.
    /// Needed if the note has a video, unless `why_no_after` says why there isn't one.
    #[serde(default)]
    pub after_video: String,
    /// The full path of a picture of the fix: PNG, JPEG or WebP. Dogear copies it.
    #[serde(default)]
    pub after_picture: String,
    /// The picture or video shows the fix in a preview, not in the running app. Dogear labels it as one.
    #[serde(default)]
    pub is_preview: bool,
    /// Why there's no video or picture of the fix, in one short sentence.
    #[serde(default)]
    pub why_no_after: String,
}
