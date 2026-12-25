// Take me there in the real app. The window that's recorded can't move you anywhere, so this plays its part: it says
// where you are, and answers Dogear as docs/telling-dogear.md asks an app to. run.mjs runs these steps between its own.
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/** `window` is the window that's recorded: its title, and the id of its process. */
export function thereSteps({ app, place, front, until, note, window }) {
  // Apps always say things about themselves here, wherever the notes are.
  const live = join(homedir(), "Dogear", ".live");
  const [says, wants] = ["json", "go.json"].map((end) => join(live, `${window.pid}.${end}`));
  const saying = { goThere: "go 1 2 3", position: { x: 1, y: 2, z: 3 }, takesYouThere: true };
  let problem = "";
  let asked = null;
  let timer;

  function tick() {
    if (existsSync(wants)) {
      asked = JSON.parse(readFileSync(wants, "utf8"));
      rmSync(wants);
      saying.went = { id: asked.id, problem };
    }
    writeFileSync(`${says}.new`, JSON.stringify(saying));
    try {
      renameSync(`${says}.new`, says);
    } catch {
      // Windows says no while Dogear reads it. It's written again in a moment.
    }
  }
  function stop() {
    clearInterval(timer);
    for (const file of [says, `${says}.new`, wants]) rmSync(file, { force: true });
  }
  process.on("exit", stop);

  return {
    start: () => {
      mkdirSync(live, { recursive: true });
      tick();
      timer = setInterval(tick, 250);
    },
    "takes you back to where you made the note": async () => {
      const { place: made } = note();
      if (made?.goThere !== saying.goThere || made.takesYouThere || made.went) throw new Error(JSON.stringify(note(), null, 2));

      problem = "The door is shut.";
      await app.click(".there");
      await app.waitFor(".problem", { text: `couldn't take you there: ${problem}` });

      problem = "";
      asked = null;
      place("-Title", window.title, "-Minimize");
      place("-Front");
      await until("Dogear being in front", () => front() === "Dogear");
      // Nothing is written while those scripts run. After 10 seconds without a word Dogear takes the app for closed, and
      // the button copies the way until it hears from it again.
      await app.waitFor(".there", { text: "Take me there" });
      await app.click(".there");
      await until("Going there", () => asked);
      if (JSON.stringify(asked.place) !== JSON.stringify(made)) throw new Error(JSON.stringify({ asked, made }, null, 2));
      await until("Being back in the app", () => front() === window.title);
      stop();
    },
  };
}
