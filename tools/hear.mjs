// The program that listens while you talk to the note box (src-tauri/hear) isn't in the app's workspace. This checks it,
// or builds it and puts it in a folder:
//
//   node tools/hear.mjs check <Rust target>
//   node tools/hear.mjs build <Rust target> <folder>
//
// It needs sherpa-onnx's library, made for that target. That's downloaded once, and used only if it's the file it was when
// this was written.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, renameSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";

const crate = join(dirname(fileURLToPath(import.meta.url)), "..", "src-tauri", "hear");
const downloads = join(crate, "target", "library");

/** The file for each target, without its version, and its SHA-256. */
const LIBRARIES = {
  "x86_64-pc-windows-msvc": ["win-x64-static-MT-Release-lib", "e20324f24f74efd6977b7b17bd21f0304e019c49f57f03fc81b40302c29a2be3"],
  "aarch64-pc-windows-msvc": ["win-arm64-static-MT-Release-lib", "dac9004b09269b4f529e011a3db311b0d4305a72468d764d817a43b2ac8f5a2a"],
  // Only to try it with a recording: there it has no microphone.
  "x86_64-unknown-linux-gnu": ["linux-x64-static-lib", "26b2dcc7d07885bf3d0662c656bd6f8bdd24f83dad024fead68b1571aba052ed"],
};

async function isWhole(file, sum) {
  if (!existsSync(file)) return false;
  const hash = createHash("sha256");
  await pipeline(createReadStream(file), hash);
  return hash.digest("hex") === sum;
}

/** The folder with the library for `target`. */
async function library(target) {
  if (!LIBRARIES[target]) throw new Error(`There's no library for ${target}`);
  const [name, sum] = LIBRARIES[target];
  const version = readFileSync(join(crate, "Cargo.toml"), "utf8").match(/^sherpa-onnx = .*"=([\d.]+)"/m)[1];
  const file = join(downloads, `sherpa-onnx-v${version}-${name}.tar.bz2`);
  if (await isWhole(file, sum)) return downloads;
  const url = `https://github.com/k2-fsa/sherpa-onnx/releases/download/v${version}/${basename(file)}`;
  console.log(`Downloading ${url}`);
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`${url} answered ${answer.status}`);
  mkdirSync(downloads, { recursive: true });
  await pipeline(Readable.fromWeb(answer.body), createWriteStream(`${file}.part`));
  if (!(await isWhole(`${file}.part`, sum))) throw new Error(`${url} isn't the file it was`);
  renameSync(`${file}.part`, file);
  return downloads;
}

const [what, target, folder] = process.argv.slice(2);
const env = { ...process.env, SHERPA_ONNX_ARCHIVE_DIR: await library(target) };
/** In the crate's own folder, which has its settings for the compiler. */
const cargo = (command, ...more) =>
  execFileSync("cargo", [command, "--locked", "--features", "engine", "--target", target, ...more], { cwd: crate, stdio: "inherit", env });

if (what === "check") {
  cargo("clippy", "--all-targets", "--", "-D", "warnings");
  cargo("test");
} else {
  cargo("build", "--release", "--target-dir", "target");
  const program = target.includes("windows") ? "dogear-hear.exe" : "dogear-hear";
  mkdirSync(folder, { recursive: true });
  copyFileSync(join(crate, "target", target, "release", program), join(folder, program));
  console.log(`Built ${join(folder, program)}`);
}
