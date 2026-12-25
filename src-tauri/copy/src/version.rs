//! The server that Dogear carries, and which one it is. GitHub can put a newer one there than this Dogear has (update.rs),
//! and then that one stays.

use crate::key;

/// As `npm run cloud:build` made it. Empty in a Dogear that was built without it.
pub(crate) const SERVER: &str = include_str!(concat!(env!("OUT_DIR"), "/server.js"));
pub(crate) const TOOLS: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/dogear.wasm"));
/// When its code was committed, in seconds.
const MADE: &str = include_str!(concat!(env!("OUT_DIR"), "/made.txt"));

pub fn can_set_up() -> bool {
    !SERVER.is_empty() && !TOOLS.is_empty()
}

/// When its code was committed, and a stand-in for what's in it.
pub fn version() -> String {
    let made: u64 = MADE.trim().parse().unwrap_or(0);
    format!("{made}-{}", &key::hash(&[SERVER.as_bytes(), TOOLS].concat())[..12])
}

/// Whether this Dogear's server goes in place of the one that's there: it's another one, and that one isn't newer.
pub fn replaces(there: &str) -> bool {
    let ours = version();
    parts(&ours).1 != parts(there).1 && !is_newer(there, &ours)
}

/// One from before versions had a time is older than any other.
pub(crate) fn is_newer(one: &str, other: &str) -> bool {
    parts(one).0 > parts(other).0
}

fn parts(version: &str) -> (u64, &str) {
    version.split_once('-').map_or((0, version), |(made, what)| (made.parse().unwrap_or(0), what))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_newer_server_stays_and_an_older_one_goes() {
        let ours = version();
        let (made, what) = parts(&ours);
        assert_eq!(what.len(), 12, "{ours}");
        assert!(!replaces(&ours) && !replaces(what), "it's the same one");
        assert!(!replaces(&format!("{}-{what}", made + 1)) && !replaces(&format!("{}-other", made + 1)));
        assert!(replaces("abcdef012345") && replaces(&format!("{made}-other")));
        assert!(made == 0 || replaces(&format!("{}-other", made - 1)));
        assert!(is_newer("2-a", "1-b") && !is_newer("1-a", "1-b") && !is_newer("abc", "0-b"));
    }
}
