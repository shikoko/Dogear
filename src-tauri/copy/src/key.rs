//! Text that nobody can guess, and what stands for it where it shouldn't be kept.

use sha2::{Digest, Sha256};

use crate::{Problem, Result};

/// Letters and digits that can't be taken for one another.
const PLAIN: &[u8; 32] = b"ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

fn letters(count: usize) -> Result<String> {
    let mut bytes = vec![0; count];
    getrandom::fill(&mut bytes)
        .map_err(|problem| Problem::said(format!("Windows gave no random numbers: {problem}")))?;
    Ok(bytes.iter().map(|byte| char::from(PLAIN[usize::from(byte % 32)])).collect())
}

/// What you type to let an AI in: "ABCD-EFGH-JKLM-NPQR-STUV".
pub fn code() -> Result<String> {
    let all: Vec<char> = letters(20)?.chars().collect();
    Ok(all.chunks(4).map(|four| four.iter().collect::<String>()).collect::<Vec<_>>().join("-"))
}

/// What Dogear shows its server.
pub fn secret() -> Result<String> {
    letters(40)
}

/// The end of a name, so that the server's address can't be guessed.
pub fn ending() -> Result<String> {
    Ok(letters(10)?.to_lowercase())
}

pub fn hash(text: &[u8]) -> String {
    Sha256::digest(text).iter().map(|byte| format!("{byte:02x}")).collect()
}

/// The server compares a code whatever way it was typed.
pub fn hash_of_code(code: &str) -> String {
    hash(code.chars().filter(char::is_ascii_alphanumeric).collect::<String>().to_uppercase().as_bytes())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_code_can_be_read_out_and_is_never_the_same() {
        let one = code().unwrap();
        assert!(one.len() == 24 && one.split('-').all(|four| four.len() == 4), "{one}");
        assert_ne!(one, code().unwrap());
        assert_eq!(hash_of_code("abcd-2345"), hash(b"ABCD2345"));
        assert_eq!(hash(b"abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    }
}
