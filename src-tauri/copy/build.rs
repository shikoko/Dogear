// The server that goes to Cloudflare, which `npm run cloud:build` makes in cloud/dist. Without it Dogear builds, and only
// can't set a cloud copy up.
use std::path::{Path, PathBuf};
use std::{env, fs};

fn main() {
    let built = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../cloud/dist");
    let out = PathBuf::from(env::var_os("OUT_DIR").unwrap_or_default());
    println!("cargo::rerun-if-changed={}", built.display());
    for name in ["server.js", "dogear.wasm", "made.txt"] {
        let from = built.join(name);
        println!("cargo::rerun-if-changed={}", from.display());
        if let Err(problem) = fs::write(out.join(name), fs::read(from).unwrap_or_default()) {
            println!("cargo::error={name} couldn't be put in Dogear: {problem}");
        }
    }
}
