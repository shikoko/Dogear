// Go there in the real app, with an app that's made up (live.mjs). run.mjs runs these steps between its own.
import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { liveApp } from "./live.mjs";

/** `window` is the window that's recorded: its title, and the id of its process. `project` is the folder of its notes. */
export function thereSteps({ app, place, front, until, note, project, window }) {
  const saying = { goThere: "go 1 2 3", position: { x: 1, y: 2, z: 3 }, takesYouThere: true };
  const live = liveApp(window.pid, saying);

  /** Presses the button with Dogear in front. The app has to be asked for this place, and to be in front then. */
  async function go(wanted) {
    [live.asked, live.problem] = [[], ""];
    place("-Front");
    await until("Dogear being in front", () => front() === "Dogear");
    await app.click(".there");
    const [asked] = await until("Going there", () => live.asked.length > 0 && live.asked);
    if (JSON.stringify(asked.place) !== JSON.stringify(wanted)) throw new Error(JSON.stringify({ asked, wanted }, null, 2));
    const seen = new Set();
    await until("Being back in the app", () => seen.add(front()).has(window.title)).catch((error) => {
      throw new Error(`${error.message}. In front: ${[...seen].join(", ")}`);
    });
    live.stop();
  }

  return {
    start: live.start,
    fromNote: {
      "takes you back to where you made the note": async () => {
        const { place: made } = note();
        if (made?.goThere !== saying.goThere || made.takesYouThere || made.went) throw new Error(JSON.stringify(note(), null, 2));
        live.problem = "The door is shut.";
        await app.click(".there");
        await app.waitFor(".problem", { text: `couldn't take you there: ${live.problem}` });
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
        live.start();
        await go({ goThere: "go 4 5 6" });
        rmSync(plan);
      },
    },
  };
}
