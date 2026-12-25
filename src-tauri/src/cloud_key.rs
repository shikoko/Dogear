//! Keeps the cloud copy's key and code with your Windows passwords (Credential Manager), and never in a file.

use dogear_copy::cloudflare::{Made, Secrets};
use keyring::Entry;

use crate::error::{Error, Result};

fn place(made: &Made) -> Result<Entry> {
    Entry::new("Dogear", &made.name).map_err(|problem| in_words(&problem))
}

fn in_words(problem: &keyring::Error) -> Error {
    match problem {
        keyring::Error::NoEntry => Error::said(
            "The key for the cloud copy isn't with your Windows passwords any more. Turn the cloud copy off, and set it up \
             again.",
        ),
        other => Error::said(format!("Windows couldn't keep or give the key for the cloud copy: {other}")),
    }
}

pub fn keep(made: &Made, secrets: &Secrets) -> Result<()> {
    let text = serde_json::to_string(secrets)?;
    place(made)?.set_password(&text).map_err(|problem| in_words(&problem))
}

pub fn get(made: &Made) -> Result<Secrets> {
    let text = place(made)?.get_password().map_err(|problem| in_words(&problem))?;
    Ok(serde_json::from_str(&text)?)
}

/// Forgets it. It may be gone already.
pub fn forget(made: &Made) {
    let _ = place(made).map(|place| place.delete_credential());
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn windows_keeps_it_until_its_forgotten() {
        let mut made = Made::default();
        made.name = format!("dogear-test-{}", std::process::id());
        assert!(get(&made).err().unwrap().to_string().contains("set it up again"));
        let secrets = r#"{"key":"k","key_id":"i","secret":"s","code":"ABCD-EFGH"}"#;
        keep(&made, &serde_json::from_str(secrets).unwrap()).unwrap();
        assert_eq!(get(&made).unwrap().code, "ABCD-EFGH");
        forget(&made);
        assert!(get(&made).is_err());
        forget(&made);
    }
}
