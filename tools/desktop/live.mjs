// A made-up app that tells Dogear about itself, and does what Dogear asks it to, as docs/telling-dogear.md describes. The
// window that's recorded can't do that by itself, so this plays its part.
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/** The file Dogear writes, and where the app says how it went. */
const ASKS = { go: "went", run: "ran" };

/** `pid` is the process of the window. `does` is what the app does when it's asked, unless it says that there's a problem. */
export function liveApp(pid, saying, does = () => {}) {
  // Apps always say things about themselves here, wherever the notes are.
  const live = join(homedir(), "Dogear", ".live");
  const says = join(live, `${pid}.json`);
  const files = Object.entries(ASKS).map(([kind, answer]) => [join(live, `${pid}.${kind}.json`), answer]);
  const app = { asked: [], problem: "", start, stop };
  let timer;

  function tick() {
    for (const [file, answer] of files) {
      if (!existsSync(file)) continue;
      const { id, ...what } = JSON.parse(readFileSync(file, "utf8"));
      rmSync(file);
      app.asked.push(what);
      if (!app.problem) does(what);
      saying[answer] = { id, problem: app.problem };
    }
    writeFileSync(`${says}.new`, JSON.stringify(saying));
    try {
      renameSync(`${says}.new`, says);
    } catch {
      // Windows says no while Dogear reads it. It's written again in a moment.
    }
  }
  function start() {
    mkdirSync(live, { recursive: true });
    tick();
    timer = setInterval(tick, 250);
  }
  function stop() {
    clearInterval(timer);
    for (const file of [says, `${says}.new`, ...files.map(([file]) => file)]) rmSync(file, { force: true });
  }
  process.on("exit", stop);
  return app;
}
