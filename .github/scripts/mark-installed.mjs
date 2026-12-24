// Marks a program built by Tauri as installed by its NSIS installer, which is how the updater
// knows what to download:
//
//   node .github/scripts/mark-installed.mjs <the .exe>
import { readFileSync, writeFileSync } from "node:fs";

const file = process.argv[2];
const program = readFileSync(file);
const at = program.indexOf("__TAURI_BUNDLE_TYPE_VAR_UNK");
if (at < 0) {
  console.error(`::error::${file} has no bundle type to mark. Has Tauri changed how it does this?`);
  process.exit(1);
}
program.write("__TAURI_BUNDLE_TYPE_VAR_NSS", at);
writeFileSync(file, program);
