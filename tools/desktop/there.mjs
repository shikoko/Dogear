// Go there in the real app, with an app that's made up (live.mjs). run.mjs runs these steps between its own.
import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { liveApp } from "./live.mjs";

/** `window` is the window that's recorded: its title, and the id of its process. `project` is the folder of its notes. */
export function thereSteps({ app, press, place, front, until, note, project, window }) {
  const saying = { goThere: "go 1 2 3", position: { x: 1, y: 2, z: 3 }, takesYouThere: true, runsCommands: ["go"] };
  const live = liveApp(window.pid, saying);
  const plan = join(project, "plans", "well.md");

  /** Presses a button with Dogear in front. The app has to be asked for this, and to be in front then. */
  async function go(wanted, button = ".there") {
    [live.asked, live.problem] = [[], ""];
    place("-Front");
    await until("Dogear being in front", () => front() === "Dogear");
    await app.click(button, "Go there");
    const [asked] = await until("Going there", () => live.asked.length > 0 && live.asked);
    if (JSON.stringify(asked) !== JSON.stringify(wanted)) throw new Error(JSON.stringify({ asked, wanted }, null, 2));
    const seen = new Set();
    await until("Being back in the app", () => seen.add(front()).has(window.title)).catch((error) => {
      throw new Error(`${error.message}. In front: ${[...seen].join(", ")}`);
    });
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
        await go({ place: made });
        live.stop();
      },
    },
    fromStep: {
      "takes you to the places of a step, one after another": async () => {
        writeFileSync(plan, "# The well\n\n- Look down the well: `go 4 5 6`\n  Do: Go to the baker\n  There: `go baker`\n");
        await app.goTo(".notebook");
        await app.click(".sidebar button", "The well");
        await app.click("button", "Start");
        await app.waitFor(".plan h1", { text: "Look down the well" });
        // It can only go there itself with an app that says it can.
        await app.waitFor(".places .there", { text: "Copy spot" });
        live.start();
        await app.waitFor(".places .there", { text: "Go there" });
        await go({ place: { goThere: "go 4 5 6" } }, "li:nth-child(1) .there");
        await app.waitFor("li:nth-child(1) .there.is-worked");
        await go({ command: "go baker" }, "li:nth-child(2) .there");
        await app.waitFor("li:nth-child(2) .there.is-worked");
      },
      "takes you to them from the small box too, which stays open and keeps the keys": async () => {
        press("%a", window.title);
        await app.goTo(".window-note .now");
        await app.waitFor(".now .command.runs", { text: "Go there" });
        live.asked = [];
        // You've been to both, so it starts with the first again.
        for (const wanted of [{ place: { goThere: "go 4 5 6" } }, { command: "go baker" }]) {
          const hasKeys = () => app.execute("return document.hasFocus() && !document.querySelector('.now .is-running');");
          await until("The small box having the keys", hasKeys);
          press("t");
          await until("Going there", () => live.asked.length > 0);
          const asked = live.asked.splice(0);
          if (JSON.stringify(asked) !== JSON.stringify([wanted])) throw new Error(JSON.stringify({ asked, wanted }, null, 2));
          await until("The small box keeping the keys", hasKeys);
        }
        await app.waitFor(".now .command.is-worked", { text: "2 Go there" });
        press("{ESC}");
        live.stop();
        rmSync(plan);
      },
    },
  };
}
