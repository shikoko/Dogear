//! How Dogear and the program that listens talk: a line of JSON for each thing asked or told.

use std::io::{self, BufRead, Write};

use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};

/// What Dogear asks. `number` is which time you talked, as an answer can come after you've let go of it.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "ask", rename_all = "camelCase")]
pub enum Ask {
    /// Start listening. `names` are words it wouldn't know, like a dog's name in a game.
    Listen { number: u64, names: Vec<String> },
    /// Stop listening, and write down what was said.
    Write,
    /// Stop listening, and forget it.
    Forget,
}

/// What it tells Dogear.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "told", rename_all = "camelCase")]
pub enum Told {
    /// The microphone is on.
    Listening {
        number: u64,
        microphone: String,
    },
    /// How loud you are, from 0 to 1.
    Loud {
        number: u64,
        loud: f32,
    },
    /// It stopped listening, and writes it down now.
    Writing {
        number: u64,
    },
    /// What you said. Empty if nothing was heard.
    Said {
        number: u64,
        text: String,
    },
    Problem {
        number: u64,
        problem: String,
    },
}

/// Writes one line, and sends it off at once.
pub fn send(to: &mut impl Write, what: &impl Serialize) -> io::Result<()> {
    let mut line = serde_json::to_vec(what)?;
    line.push(b'\n');
    to.write_all(&line)?;
    to.flush()
}

/// Every line that can be read as one of these, until the other side closes. Anything else is passed over, as a library can
/// print something too.
pub fn receive<T: DeserializeOwned>(from: impl BufRead) -> impl Iterator<Item = T> {
    from.split(b'\n').map_while(Result::ok).filter_map(|line| serde_json::from_slice(&line).ok())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn what_is_sent_arrives_the_same() {
        let asks =
            [Ask::Listen { number: 7, names: vec!["Biscuit".into(), "Zoë \"Z\"".into()] }, Ask::Write, Ask::Forget];
        let mut wire = Vec::new();
        for ask in &asks {
            send(&mut wire, ask).unwrap();
        }
        assert_eq!(receive::<Ask>(&wire[..]).collect::<Vec<_>>(), asks);
    }

    #[test]
    fn what_a_library_prints_is_passed_over() {
        let wire =
            b"loading\n\xff\xfe\n{\"told\":\"said\",\"number\":2,\"text\":\"It\\nrains\"}\n{\"told\":\"other\"}\n";
        assert_eq!(
            receive::<Told>(&wire[..]).collect::<Vec<_>>(),
            [Told::Said { number: 2, text: "It\nrains".into() }]
        );
    }
}
