// Take me there in the real app. The window that's recorded can't move you anywhere, so this plays its part: it says
// where you are, and answers Dogear as docs/telling-dogear.md asks an app to. run.mjs runs these steps between its own.
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/** `window` is the window that's recorded: its title, and the id of its process. `project` is the folder of its notes. */
export function thereSteps({ app, place, front, until, note, project, window }) {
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

  function start() {
    mkdirSync(live, { recursive: true });
    tick();
    timer = setInterval(tick, 250);
  }
  /** Presses the button with Dogear in front. The app has to be asked for this place, and to be in front then. */
  async function go(wanted) {
    [asked, problem] = [null, ""];
    place("-Front");
    await until("Dogear being in front", () => front() === "Dogear");
    await app.click(".there");
    await until("Going there", () => asked);
    if (JSON.stringify(asked.place) !== JSON.stringify(wanted)) throw new Error(JSON.stringify({ asked, wanted }, null, 2));
    const seen = new Set();
    await until("Being back in the app", () => seen.add(front()).has(window.title)).catch((error) => {
      throw new Error(`${error.message}. In front: ${[...seen].join(", ")}`);
    });
    stop();
  }

  return {
    start,
    fromNote: {
      "takes you back to where you made the note": async () => {
        const { place: made } = note();
        if (made?.goThere !== saying.goThere || made.takesYouThere || made.went) throw new Error(JSON.stringify(note(), null, 2));
        problem = "The door is shut.";
        await app.click(".there");
        await app.waitFor(".problem", { text: `couldn't take you there: ${problem}` });
        place("-Title", window.title, "-Minimize");
        await go(made);
      },
    },
    fromStep: {
      "takes you where a step's command goes": async () => {
        const plan = join(project, "plans", "well.md");
        writeFileSync(plan, "# The well\n\n- Look down the well: `go 4 5 6`\n");
        await app.goTo(".notebook");
        await app.click(".sidebar button", "The well");
        await app.click("button", "Start");
        await app.waitFor(".plan h1", { text: "Look down the well" });
        // Only an app that says it can has the button.
        if (await app.execute("return Boolean(document.querySelector('.there'));")) throw new Error("The button is there already");
        start();
        await go({ goThere: "go 4 5 6" });
        rmSync(plan);
      },
    },
  };
}
