// The commands of a test plan in the real app: one that works, one that fails while you're in another app, and one
// that's stopped. They're small ones, in a folder made for this. run.mjs runs these steps after its own.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { startAi } from "./ai.mjs";

const SCRIPTS = {
  "count.mjs": `console.log("Two hinges");`,
  // Long enough to go to another app meanwhile.
  "build.mjs": `console.log("Checking 2 files"); setTimeout(() => { console.log("door.ts(4,2): error TS1: a hinge is missing"); process.exit(2); }, 9000);`,
  "listen.mjs": `import { writeFileSync } from "node:fs"; writeFileSync("listen.pid", String(process.pid)); setInterval(() => console.log("creak"), 300);`,
};

const PLAN = `# Hinges
Branch: feature/hinges

- Build the hinges
  Do: Count them
  Run: node count.mjs && echo Both are there
  Do: Build them
  Run: node build.mjs
  See: Nothing is missing
- Listen to the door
  Run: node listen.mjs
`;

const runs = (id) => {
  try {
    return process.kill(id, 0);
  } catch {
    return false;
  }
};

/** `window` is the window that's recorded: its title, and the id of its process. */
export function commandSteps({ app, press, until, binary, notes, project, window }) {
  const code = join(notes, "code");
  // Apps always say things about themselves here, wherever the notes are.
  const says = join(homedir(), "Dogear", ".live", `${window.pid}.json`);
  process.on("exit", () => rmSync(says, { force: true }));

  return {
    "runs a step's command in the folder you say": async () => {
      mkdirSync(join(code, ".git"), { recursive: true });
      writeFileSync(join(code, ".git", "HEAD"), "ref: refs/heads/feature/hinges\n");
      for (const [name, text] of Object.entries(SCRIPTS)) writeFileSync(join(code, name), text);
      mkdirSync(join(homedir(), "Dogear", ".live"), { recursive: true });
      writeFileSync(says, JSON.stringify({ folder: code }));
      writeFileSync(join(project, "plans", "hinges.md"), PLAN);

      await app.goTo(".notebook");
      await app.click(".sidebar button", "Hinges");
      await app.waitFor(".plan-end h1", { text: "Hinges" });
      await app.click("button", "Start");
      await app.waitFor(".where-code .path");
      await app.click("button", "Use this folder");
      await app.waitFor(".runs-in", { text: "feature/hinges" });
      if (existsSync(join(project, "plans", "hinges.printed"))) throw new Error("Something ran before anyone pressed Run");
      await app.click("button[aria-label^='Run node count.mjs']");
      await app.waitFor(".runner.is-worked", { text: "node count.mjs" });
      await app.waitFor(".printed", { text: "Both are there" });
      const printed = readFileSync(join(project, "plans", "hinges.printed", "1.txt"), "utf8");
      if (!/^Two hinges\r?\nBoth are there/.test(printed)) throw new Error(printed);
    },
    "says over the app that a command failed, and goes to its step": async () => {
      await app.click("button[aria-label^='Run node build.mjs']");
      press("{F15}", window.title);
      // The line about the command before this one can still be there, if the notebook wasn't in front when that ended.
      await app.goTo(".told.is-failed", { timeout: 30_000 });
      await app.waitFor(".told.is-failed", { text: "node build.mjs", timeout: 2000 });
      if (await app.execute("return document.hasFocus();")) throw new Error("The line took the keyboard");
      press("%a");
      await app.goTo(".window-note .now");
      await app.waitFor(".now", { text: "Build the hinges" });
      await app.waitFor(".now .last.bad", { text: "a hinge is missing" });
      await until("The small box having the keys", () => app.execute("return document.hasFocus();"));
      press("{ESC}");
      await app.goTo(".notebook");
    },
    "tells an AI what a command printed": async () => {
      const ai = await startAi(binary, notes);
      const told = await ai.use("read_results", { project: "Lantern", plan: "hinges" });
      for (const words of ["`node build.mjs` failed after", "with code 2", "error TS1: a hinge is missing", "` worked, in"]) {
        if (!told.includes(words)) throw new Error(`It doesn't say "${words}":\n${told}`);
      }
      await ai.stop();
    },
    "stops a command, with everything it started": async () => {
      await app.click(".step", "Listen to the door");
      await app.click("button[aria-label^='Run node listen.mjs']");
      await app.waitFor(".printed.live", { text: "creak" });
      const id = Number(readFileSync(join(code, "listen.pid"), "utf8"));
      if (!runs(id)) throw new Error("It isn't running");
      await app.click(".runner button", "Stop");
      await app.waitFor(".runner.is-stopped");
      await until("Stopping it", () => !runs(id));
    },
  };
}
