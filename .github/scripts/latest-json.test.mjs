// @vitest-environment node
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, expect, it } from "vitest";

const script = join(dirname(fileURLToPath(import.meta.url)), "latest-json.mjs");
const X64 = "Dogear_0.2.0_x64-setup.exe";
const ARM = "Dogear_0.2.0_arm64-setup.exe";
let folder;
beforeEach(() => (folder = mkdtempSync(join(tmpdir(), "latest-json-"))));
afterEach(() => rmSync(folder, { recursive: true, force: true }));

function write(assets) {
  const release = join(folder, "release.json");
  const out = join(folder, "latest.json");
  writeFileSync(release, JSON.stringify({ body: "What's new", assets: assets.map((name) => ({ name })) }));
  execFileSync("node", [script, "o/r", "v0.2.0", release, folder, out]);
  return existsSync(out) ? JSON.parse(readFileSync(out, "utf8")) : null;
}

it("lists the setup for each kind of processor, with its signature", () => {
  writeFileSync(join(folder, `${X64}.sig`), "x64 signature\n");
  writeFileSync(join(folder, `${ARM}.sig`), "arm signature\n");
  const latest = write([X64, `${X64}.sig`, ARM, `${ARM}.sig`]);
  expect(latest).toMatchObject({ version: "0.2.0", notes: "What's new" });
  expect(Object.keys(latest.platforms).sort()).toEqual(["windows-aarch64", "windows-aarch64-nsis", "windows-x86_64", "windows-x86_64-nsis"]);
  expect(latest.platforms["windows-x86_64"]).toEqual({
    url: `https://github.com/o/r/releases/download/v0.2.0/${X64}`,
    signature: "x64 signature",
  });
  expect(latest.platforms["windows-aarch64"].signature).toBe("arm signature");
});

it("offers nothing that isn't signed", () => {
  expect(write([X64])).toBeNull();
});
