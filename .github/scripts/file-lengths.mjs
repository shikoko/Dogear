// Checks that no file of code is longer than 500 lines (CLAUDE.md, "Rules"):
//
//   node .github/scripts/file-lengths.mjs
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const LIMIT = 500;
const CODE = /\.(rs|tsx?|m?js|css|html|py|sh|ps1|nsh|ya?ml|toml)$/;

/** Whether the limit is for this file. Lock files, JSON and Markdown aren't code. */
export const counted = (path) => CODE.test(path);

/** How many lines `text` has. A line break at the end starts no line. */
export const lineCount = (text) => (text === "" ? 0 : text.split("\n").length - (text.endsWith("\n") ? 1 : 0));

/** What's wrong, given each file's length by its path. */
export const tooLong = (lengths) =>
  Object.entries(lengths)
    .filter(([, lines]) => lines > LIMIT)
    .map(([path, lines]) => `${path} has ${lines} lines, more than ${LIMIT}. Split it by what its parts do.`);

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = new URL("../../", import.meta.url);
  const files = execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8" }).split("\0").filter(counted);
  const there = files.filter((path) => existsSync(new URL(path, root)));
  const problems = tooLong(Object.fromEntries(there.map((path) => [path, lineCount(readFileSync(new URL(path, root), "utf8"))])));
  for (const problem of problems) console.log(`::error::${problem}`);
  if (problems.length) process.exit(1);
  console.log(`Every file of code is within ${LIMIT} lines.`);
}
