//! What an AI is told in the cloud copy where it isn't the same as on the person's computer. Everything else is said once,
//! in mcp.rs and inputs.rs.

use std::sync::Arc;

use rmcp::handler::server::router::tool::ToolRouter;
use serde_json::Value;

/// What's said there, and what's said here instead.
const WORDS: [(&str, &str); 10] = [
    (
        "what they typed, a picture, and often a short video with the seconds before.",
        "what they typed, a picture, and often a short video with the seconds before. This is the copy of them in the \
         cloud. What you do here reaches the person's computer when it's on, so if you also have Dogear's tools on that \
         computer, use those.",
    ),
    (
        "Its pictures, video and log are files in the folder it names. Open them there, or look at pictures with \
         `see_pictures`.",
        "`get_files` gives links to its pictures, video and log, and `see_pictures` shows pictures.",
    ),
    (
        "with a picture or a video of the fix. It takes",
        "with a picture or a video of the fix from `send_files`. It takes",
    ),
    ("the folder with its pictures, video and log,", "the names of its files,"),
    ("The full-size ones are in the note's\nfolder.", "`get_files` has the\nfull-size ones."),
    ("or the path of its folder or its `note.md`", "or the path that `read_results` gives"),
    ("The full path of a video of the fix: H.264", "The name that `send_files` gave for a video of the fix: H.264"),
    ("The full path of a picture of the fix: PNG", "The name that `send_files` gave for a picture of the fix: PNG"),
    (" Dogear copies it.", ""),
    (
        "Start each note with its file: note.md says where the pictures are and what to do when it's fixed.",
        "Read each note with `read_note`: it takes the paths above.",
    ),
];

pub fn in_the_cloud(text: &str) -> String {
    WORDS.iter().fold(text.to_string(), |text, (there, here)| text.replace(there, here))
}

/// Every piece of text in it.
fn change_all(value: &mut Value) {
    match value {
        Value::String(text) => *text = in_the_cloud(text),
        Value::Array(all) => all.iter_mut().for_each(change_all),
        Value::Object(all) => all.values_mut().for_each(change_all),
        _ => {}
    }
}

/// What the tools say about themselves, and about what they take.
pub fn change_tools<S>(mut tools: ToolRouter<S>) -> ToolRouter<S> {
    for tool in tools.map.values_mut().map(|route| &mut route.attr) {
        if let Some(words) = &tool.description {
            tool.description = Some(in_the_cloud(words).into());
        }
        Arc::make_mut(&mut tool.input_schema).values_mut().for_each(change_all);
    }
    tools
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::mcp::{INSTRUCTIONS, Server};
    use crate::plan_results::START_WITH;

    #[test]
    fn everything_that_is_changed_is_still_said_somewhere() {
        let tools = Server::tool_router().list_all();
        let texts = |value: &Value| {
            let (mut all, mut left) = (Vec::new(), vec![value.clone()]);
            while let Some(value) = left.pop() {
                match value {
                    Value::String(text) => all.push(text),
                    Value::Array(values) => left.extend(values),
                    Value::Object(values) => left.extend(values.into_iter().map(|(_, value)| value)),
                    _ => {}
                }
            }
            all.join("\n\n")
        };
        let said = format!("{INSTRUCTIONS}\n{START_WITH}\n{}", texts(&serde_json::to_value(tools).unwrap()));
        for (there, _) in WORDS {
            assert!(said.contains(there), "nothing says this any more: {there}\n\n{said}");
        }
        // Older versions of Claude Code cut the instructions there.
        assert!(INSTRUCTIONS.len() <= 2048 && in_the_cloud(INSTRUCTIONS).len() <= 2048);
    }
}
