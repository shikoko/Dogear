// Tests Dogear itself on Windows, not only its pages: it adds an app, records its window, makes a
// note with the shortcut, takes the note from New to Fixed, goes through a test plan and runs its commands. An AI
// answers the note over MCP on the way, and Dogear takes you back to where it was made. A note is spoken, which downloads
// what that needs (473 MB). Claude Code is connected and disconnected, if it's installed, and the notes are copied to a
// stand-in for Cloudflare on this computer. Then Dogear is started again, and opens where it was.
//
//   npm run test:desktop               build the app, then test it
//   npm run test:desktop -- --no-build test the app that's built already
//
// It opens a window of its own to record, and presses keys, so leave the computer alone for the
// minute it takes. Your own notes and settings aren't touched, and neither are Claude Code's: it keeps
// its own in temporary folders. One made-up note ends up in your Recycle Bin. Quit your Dogear first, as both
// would want the same shortcut.
//
// Needs tauri-driver (cargo install tauri-driver --locked) and msedgedriver.exe on the PATH
// (.github/scripts/edge-driver.sh). The way it works is Tributary's (tools/e2e).
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { startAi } from "./ai.mjs";
import { startCloudflare } from "./cloudflare.mjs";
import { commandSteps } from "./commands.mjs";
import { numberSteps } from "./numbers.mjs";
import { end, opensWhereItWas } from "./reopen.mjs";
import { SAID, talkingSteps } from "./talking.mjs";
import { thereSteps } from "./there.mjs";
import { startSession } from "./webdriver.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");
const target = join(root, "src-tauri", "target", "desktop-test");
const binary = join(target, "debug", "dogear.exe");
const output = join(here, "output");
const TITLE = "Dogear test window";
const OPENING = "Dogear opening window";
const PORT = 4444;

if (process.platform !== "win32") {
  console.error("Dogear only runs on Windows, and so does this.");
  process.exit(1);
}

// An identifier of its own, so it can run beside your Dogear. msedgedriver needs a port to reach
// the pages by, which only the windows themselves can ask for; the rest is what Tauri asks for.
const additionalBrowserArgs = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --remote-debugging-port=0";
if (!process.argv.includes("--no-build")) {
  const config = JSON.parse(readFileSync(join(root, "src-tauri", "tauri.conf.json"), "utf8"));
  const windows = config.app.windows.map((window) => ({ ...window, additionalBrowserArgs }));
  const own = JSON.stringify({ identifier: "io.github.shikoko.dogear.test", app: { windows } });
  execFileSync("npm", ["run", "build"], { cwd: root, stdio: "inherit", shell: true });
  execFileSync("cargo", ["build", "--manifest-path", "src-tauri/Cargo.toml", "--features", "tauri/custom-protocol", "--target-dir", target], {
    cwd: root,
    stdio: "inherit",
    env: { ...process.env, TAURI_CONFIG: own },
  });
  // The Checks workflow has built what listens already, and says where it is.
  const hear = process.env.HEAR ? join(root, process.env.HEAR) : join(target, "hear");
  const host = process.arch === "arm64" ? "aarch64-pc-windows-msvc" : "x86_64-pc-windows-msvc";
  if (!process.env.HEAR) execFileSync("node", ["tools/hear.mjs", "build", host, hear], { cwd: root, stdio: "inherit" });
  copyFileSync(join(hear, "dogear-hear.exe"), join(dirname(binary), "dogear-hear.exe"));
}

const notes = mkdtempSync(join(tmpdir(), "dogear-test-"));
const claude = mkdtempSync(join(tmpdir(), "dogear-test-claude-"));
const started = [];
function start(program, args, options = {}) {
  const child = spawn(program, args, { stdio: ["ignore", "inherit", "inherit"], ...options });
  started.push(child);
  return child;
}
process.on("exit", () => {
  for (const child of started) child.kill();
  for (const made of [notes, claude]) rmSync(made, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
});
const powershell = (file, ...args) => ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", join(here, file), ...args];
const press = (...args) => execFileSync("powershell", powershell("keys.ps1", ...args), { stdio: "inherit" });
const hold = (key, seconds) => execFileSync("powershell", powershell("hold.ps1", String(key), String(seconds)), { stdio: "inherit" });
const place = (...args) => execFileSync("powershell", powershell("place.ps1", ...args), { encoding: "utf8" }).trim();
const front = () => execFileSync("powershell", powershell("front.ps1"), { encoding: "utf8" }).trim();
const isOpen = (title) => spawnSync("powershell", powershell("place.ps1", "-Title", title)).status === 0;

async function until(what, check, seconds = 20) {
  const end = Date.now() + seconds * 1000;
  for (;;) {
    const answer = await check();
    if (answer) return answer;
    if (Date.now() > end) throw new Error(`${what} didn't happen in ${seconds} seconds`);
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}

// Fixed long ago, so it goes as soon as Dogear starts.
const old = join(notes, "Attic", `2026-01-05 100000 old-lamp-${process.pid}`);
mkdirSync(old, { recursive: true });
const [oldAt, oldFixedAt] = [41, 40].map((days) => new Date(Date.now() - days * 86_400_000).toISOString());
writeFileSync(join(old, "note.json"), JSON.stringify({ text: "The old lamp", status: "fixed", at: oldAt, fixedAt: oldFixedAt }));

const cloudflare = existsSync(join(root, "cloud", "dist", "server.js")) ? await startCloudflare(root) : null;
process.on("exit", () => cloudflare?.stop());
const said = join(claude, "said.wav");
execFileSync("powershell", powershell("say.ps1", SAID, said), { stdio: "inherit" });
const env = { ...process.env, DOGEAR_HOME: notes, CLAUDE_CONFIG_DIR: claude, DOGEAR_CLOUDFLARE: cloudflare?.api ?? "", DOGEAR_HEAR_FILE: said };
start("tauri-driver", ["--port", String(PORT)], { env });
const recorded = start("powershell", powershell("window.ps1"));
const server = `http://127.0.0.1:${PORT}`;
await until("tauri-driver starting", () => fetch(`${server}/status`).then((answer) => answer.ok, () => false));

let app = await startSession(server, binary);
const ask = (command, args = {}) =>
  app.executeAsync("const [command, args, done] = arguments; window.__TAURI_INTERNALS__.invoke(command, args).then(done, (error) => done({ error }));", [command, args]);
const project = join(notes, "Lantern");
const folders = () => (existsSync(project) ? readdirSync(project) : []).filter((name) => name !== "plans").map((name) => join(project, name));
const folder = () => folders()[0];
const sameFile = (one, other) => one.toLowerCase() === other.toLowerCase();
const note = () => JSON.parse(readFileSync(join(folder(), "note.json"), "utf8"));
/** The note with these words, once it's as far as `ready` asks. */
const named = (text, ready) =>
  folders()
    .map((path) => join(path, "note.json"))
    .filter((path) => existsSync(path))
    .map((path) => JSON.parse(readFileSync(path, "utf8")))
    .find((it) => it.text === text && ready(it));

const there = thereSteps({ app, press, place, front, until, note, project, window: { title: TITLE, pid: recorded.pid } });

/** Runs the steps in order. Each needs the one before, so the first that fails is the last. */
const steps = {
  "opens its notebook": async () => {
    await app.goTo(".notebook");
  },
  "deletes a note that was fixed 40 days ago, and still counts it": async () => {
    await until("Deleting it", () => !existsSync(old));
    const list = "(New-Object -ComObject Shell.Application).Namespace(10).Items() | ForEach-Object { $_.Name }";
    const binned = execFileSync("powershell", ["-NoProfile", "-Command", list], { encoding: "utf8" });
    if (!binned.includes(basename(old))) throw new Error(`It isn't in the Recycle Bin:\n${binned}`);
    const counted = await ask("fixed_notes");
    if (counted.length !== 1 || counted[0].at !== oldAt || counted[0].fixedAt !== oldFixedAt) throw new Error(JSON.stringify(counted, null, 2));
  },
  "adds an app that's open": async () => {
    // Without an app or a note, it opens with the settings.
    await app.click("button", "Add an open app");
    await app.waitFor("form option", { text: TITLE });
    await app.execute(
      `const select = document.querySelector("form select");
       select.value = [...select.options].find((option) => option.textContent.includes(arguments[0])).value;
       select.dispatchEvent(new Event("change", { bubbles: true }));`,
      [TITLE],
    );
    await app.type("form input", "Lantern");
    await app.click("form button", "Add");
    await until("Adding it", async () => (await ask("overview")).settings.apps.some((rule) => rule.project === "Lantern"));
  },
  "records it while it's in front": async () => {
    press("{F15}", TITLE);
    await until("Recording", async () => {
      const { recording, recordingProblem } = await ask("overview");
      if (recordingProblem) throw new Error(recordingProblem);
      return recording?.title === TITLE;
    });
    there.start();
    // Long enough for a video of the usual ten seconds: a shorter one says so in the note.
    await new Promise((resolve) => setTimeout(resolve, 11_000));
  },
  "opens the note box, ready to type in, and keeps a video when pressed again": async () => {
    press("%q");
    await app.goTo(".window-note textarea, .window-note input");
    await until("The note box being ready to type in", () => app.execute("return document.hasFocus();"));
    press("%q");
    await until("Changing to a video", async () => (await ask("note_box"))?.video);
    press("The door is stuck{ENTER}");
  },
  "saves the words, the picture and the video": async () => {
    await until("Saving the video", () => folder() && note().frames.length > 0, 60);
    const { text, status, picture, clip, frames, problem } = note();
    if (text !== "The door is stuck" || status !== "new" || problem) throw new Error(JSON.stringify(note(), null, 2));
    for (const file of [picture, clip, ...frames]) {
      if (!file || statSync(join(folder(), file)).size < 500) throw new Error(`${file || "A file"} is missing or empty`);
    }
  },
  "shows the note, and gives it to Claude": async () => {
    await app.goTo(".notebook");
    await app.click(".sidebar button", "All");
    await app.waitFor("h1", { text: "The door is stuck" });
    await until("Showing the picture", () => app.execute("return [...document.querySelectorAll('main img')].some((image) => image.naturalWidth > 100);"));
    await app.click("button", "Copy for Claude");
    await until("Giving it to Claude", () => note().status === "claude");
  },
  "changes the note, and adds to it": async () => {
    await app.click("button[aria-label='Change what you said']");
    await app.type(".words-box textarea", "The door is stuck again");
    await app.click(".words-box button", "Save");
    await app.waitFor("h1", { text: "The door is stuck again" });
    await app.click("button", "Add to this note");
    await app.type(".words-box textarea", "Only after loading");
    await app.click(".words-box button", "Add");
    await app.waitFor("main", { text: "Claude hasn't read your change yet" });
    const { text, added, unread, picture, frames } = note();
    if (text !== "The door is stuck again" || added[0]?.text !== "Only after loading" || !unread || !picture || !frames.length) {
      throw new Error(JSON.stringify(note(), null, 2));
    }
  },
  "lets an AI label the note, and lets you change that": async () => {
    const ai = await startAi(binary, notes);
    const labels = { note: basename(folder()), kind: "behaviour", part: "Doors" };
    await ai.use("label_notes", { notes: [labels], new_parts: ["Doors"] });
    await app.waitFor(".labels", { text: "Doors" });
    await app.click(".labels button", "Change");
    await app.click(".choose .chip", "Idea");
    await until("Changing the kind", () => note().kind === "idea" && note().yourLabels);
    await app.click(".choose button", "Done");
    await ai.use("label_notes", { notes: [labels] });
    await ask("rename_part", { project: "Lantern", from: "Doors", to: "Gates" });
    await app.waitFor(".labels", { text: "Gates" });
    if (note().kind !== "idea" || note().part !== "Gates") throw new Error(JSON.stringify(note(), null, 2));
    await ai.stop();
  },
  "lets an AI read the note and answer it over MCP": async () => {
    const ai = await startAi(binary, notes);
    const name = basename(folder());
    const listed = await ai.use("list_notes", {});
    if (!listed.includes(name)) throw new Error(`The note isn't in the list:\n${listed}`);
    const read = await ai.use("read_note", { note: name });
    if (!read.includes("The door is stuck again") || !read.includes("Only after loading")) throw new Error(`The note doesn't have its words:\n${read}`);
    await ai.use("ready_to_check", { notes: [{ note: name, fix: "Oiled the hinges", why_no_after: "There's no real door." }] });
    await app.waitFor(".notebook", { text: "Oiled the hinges" });
    await ai.stop();
  },
  ...there.fromNote,
  "notices what Claude writes in the file too, and closes the note": async () => {
    writeFileSync(join(folder(), "note.json"), JSON.stringify({ ...note(), status: "check", fix: "Changed the lock" }));
    await app.waitFor(".notebook", { text: "Changed the lock" });
    await app.click("button", "Fixed");
    await until("Closing it", () => note().status === "fixed");
    // The video stays for a week, in case it's checked again.
    if (!note().fixedAt || !existsSync(join(folder(), "clip.mp4"))) throw new Error("The video wasn't kept");
  },
  "counts the fixed note in the statistics": async () => {
    await app.click(".sidebar button", "Statistics");
    await app.waitFor("main", { text: "1 of 1" });
    const counted = (await ask("fixed_notes")).find((it) => it.project === "Lantern");
    const moves = counted.moved.map(({ to }) => to).join();
    if (counted.tries !== 1 || counted.fixedAt !== note().fixedAt || moves !== "claude,check,fixed") throw new Error(JSON.stringify(counted, null, 2));
    await app.click(".sidebar button", "Home");
    await app.waitFor("main", { text: "Every note is fixed" });
  },
  "notices a test plan by itself, and shows its step over the app": async () => {
    mkdirSync(join(project, "plans"), { recursive: true });
    writeFileSync(join(project, "plans", "doors.md"), "# Doors\n\n- Open the door\n  Do: Walk up to it: `go door`\n  Menu: Tools > Doors > Open\n  See: It opens\n  Do: Walk around it\n  Do: Look at the hinges\n  Do: Look at the handle\n  Do: Close it again\n- Walk through it\n");
    await app.waitFor(".sidebar [title='Steps left']", { text: "2" });
    press("%a", TITLE);
    await app.goTo(".window-note .now");
    await app.waitFor(".now", { text: "Open the door" });
    // The app doesn't say that it can go there, so its number copies the way.
    await app.waitFor(".now .part.run .command", { text: "Copy spot" });
    await app.waitFor(".now .menu-path li:last-child", { text: "Open" });
    const fits = "const what = document.querySelector('.note:not(.resizing) .what'); return Boolean(what) && innerHeight > 252 && what.scrollHeight <= what.clientHeight;";
    await until("The small box being as tall as the step", () => app.execute(fits));
    await until("The small box having the keys", () => app.execute("return document.hasFocus();"));
    // Another window takes them, first the app and then the notebook. Pressing the shortcut once gives them back.
    for (const title of [TITLE, "Dogear"]) {
      place("-Title", title, "-Front");
      await app.waitFor(".no-keys", { text: "Alt+A to use the keys" });
      press("%a");
      await until(`The small box having the keys again after ${title}`, () => app.execute("return document.hasFocus() && !document.querySelector('.no-keys');"));
    }
    press("{ENTER}");
    await app.waitFor(".now", { text: "Walk through it" });
    await until("The small box being small again", () => app.execute("return Math.abs(innerHeight - 212) < 2 && document.hasFocus();"));
    const [plan] = await ask("plans");
    if (plan.answers[plan.sections[0].steps[0].key]?.verdict !== "done") throw new Error(JSON.stringify(plan, null, 2));
  },
  "ties what's wrong at a step to it": async () => {
    press("w");
    await app.waitFor(".window-note textarea");
    press("It is locked{ENTER}");
    const made = await until("Saving the note", () => named("It is locked", (note) => note.picture));
    const [plan] = await ask("plans");
    const { key } = plan.sections[0].steps[1];
    if (made.plan !== plan.name || made.step !== key || plan.answers[key]?.verdict !== "wrong") {
      throw new Error(JSON.stringify({ made, plan }, null, 2));
    }
  },
  ...there.fromStep,
  ...numberSteps({ app, press, front, until, named, project, window: { title: TITLE, pid: recorded.pid } }),
  ...commandSteps({ app, press, until, binary, notes, project, window: { title: TITLE, pid: recorded.pid } }),
  ...talkingSteps({ app, ask, press, hold, until, named, notes, title: TITLE }),
  "keeps the whole note when the app closes right after the shortcut": async () => {
    press("{F15}", TITLE);
    await until("Recording again", async () => (await ask("overview")).recording?.title === TITLE);
    await new Promise((resolve) => setTimeout(resolve, 2000));
    press("%q");
    await app.goTo(".window-note textarea, .window-note input");
    await until("The note box being ready to type in", () => app.execute("return document.hasFocus();"));
    recorded.kill();
    press("%q");
    await until("Changing to a video", async () => (await ask("note_box"))?.video);
    press("It closed{ENTER}");
    const made = await until("Saving the video", () => named("It closed", (note) => note.frames.length > 0), 60);
    if (!made.picture || !made.clip || made.clipSecondsAfter > 3.1) throw new Error(JSON.stringify(made, null, 2));
    await app.goTo(".notebook");
  },
  "says nothing when an app has closed, and waits for one that's opening": async () => {
    /** Asks until it's so, and fails if a problem shows on the way. */
    const calmly = (what, check, seconds) =>
      until(
        what,
        async () => {
          const now = await ask("overview");
          if (now.recordingProblem) throw new Error(now.recordingProblem);
          return check(now);
        },
        seconds,
      );
    await calmly("Noticing that it closed", ({ recording, waitingFor }) => !recording && !waitingFor);
    // For its first seconds its window is in front but doesn't show, and Windows doesn't let that be recorded.
    const opening = start("powershell", powershell("window.ps1", "-Title", OPENING, "-Opening", "5"));
    await calmly("Waiting for it", ({ waitingFor }) => waitingFor?.title === OPENING, 40);
    await calmly("Recording it", ({ recording, waitingFor }) => recording?.title === OPENING && !waitingFor, 40);
    opening.kill();
    await calmly("Noticing that it closed too", ({ recording, waitingFor }) => !recording && !waitingFor);
  },
  "connects Claude Code, and disconnects it": async () => {
    await app.goTo(".notebook");
    await app.click('button[aria-label="Settings"]');
    await app.click(".sidebar button", "Your AI");
    const now = async () => (await ask("connection")).claude;
    if ((await now()) === "missing" && !process.env.CI) return "Claude Code isn't installed, so this wasn't tried";
    await app.click(".connect button", "Connect Claude Code");
    await until("Connecting", async () => (await now()) === "on", 60);
    const { command, args, env } = JSON.parse(readFileSync(join(claude, ".claude.json"), "utf8")).mcpServers.dogear;
    if (!sameFile(command, binary) || args.join() !== "mcp" || env.DOGEAR_HOME !== notes) throw new Error(JSON.stringify({ command, args, env }));
    await app.click(".connect button", "Disconnect");
    await until("Disconnecting", async () => (await now()) === "off", 60);
  },
  "copies the notes to the cloud, and deletes the copy": async () => {
    if (!cloudflare) {
      if (process.env.CI) throw new Error("The server isn't built: npm run cloud:build");
      return "The server isn't built (npm run cloud:build), so this wasn't tried";
    }
    await app.click(".sidebar button", "Cloud copy");
    await app.click(".cloud button", "Set it up");
    await app.type(".cloud input[type=password]", cloudflare.key);
    await app.click(".cloud form button", "Set up");
    await app.waitFor(".cloud .state", { text: "Nothing is copied yet", timeout: 60_000 });
    // Nothing is there until a project is turned on, and what's secret is in no file.
    if ((await ask("cloud_copy")).used !== 0) throw new Error("Something was copied already");
    if (readFileSync(join(notes, "cloud.json"), "utf8").includes(cloudflare.key)) throw new Error("The key is in a file");
    await app.click(".cloud .projects label", "Lantern");
    await app.waitFor(".cloud .state", { text: "Copied just now", timeout: 60_000 });
    const { used, waiting, problem } = await ask("cloud_copy");
    if (used < 1000 || waiting || problem) throw new Error(JSON.stringify({ used, waiting, problem }));
    await app.click(".about-cloud button", "Turn off and delete the copy");
    await app.click(".about-cloud button", "Delete the copy");
    await app.waitFor(".cloud .state", { text: "Not set up", timeout: 60_000 });
    const { buckets, servers, signIns } = await cloudflare.state();
    if (buckets.length || servers.length || signIns.length || existsSync(join(notes, "cloud.json"))) {
      throw new Error(JSON.stringify({ buckets, servers, signIns }));
    }
  },
  "opens again where its window was": async () => {
    const other = "Dogear another window";
    start("powershell", powershell("window.ps1", "-Title", other));
    // It comes in front by itself, so Dogear's window is only moved after that.
    await until("Opening another window", () => isOpen(other));
    await opensWhereItWas({
      notes,
      place,
      elsewhere: () => press("{F15}", other),
      restart: async () => {
        await app.quit();
        end(binary);
        app = await startSession(server, binary);
        await app.goTo(".notebook");
      },
      until,
    });
  },
};

let failed = false;
for (const [name, run] of Object.entries(steps)) {
  try {
    const skipped = await run();
    console.log(skipped ? `  - ${name}: ${skipped}` : `  ✓ ${name}`);
  } catch (error) {
    failed = true;
    console.log(`  ✗ ${name}\n      ${error.message ?? error}`);
    console.log(JSON.stringify(await ask("overview").catch(() => null), null, 2));
    mkdirSync(output, { recursive: true });
    await app.screenshot().then((png) => writeFileSync(join(output, "page.png"), png), () => {});
    execFileSync("powershell", powershell("screen.ps1", join(output, "screen.png")), { stdio: "inherit" });
    break;
  }
}
await app.quit();
console.log(failed ? "It failed. Pictures are in tools/desktop/output." : "All good.");
process.exit(failed ? 1 : 0);
