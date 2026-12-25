// Talking to the note box in the real app: turning it on, which downloads the model, saying something, and turning it off
// again. Windows' own voice says it, into a file that's used in place of the microphone. run.mjs runs these steps.
import { existsSync } from "node:fs";
import { join } from "node:path";

/** What's said. It's put in a recording before Dogear starts. */
export const SAID = "The lamp flickers when it rains, and the door is stuck.";

export function talkingSteps({ app, ask, press, hold, until, named, notes, title }) {
  const card = ".talking";
  return {
    "downloads what it needs to listen": async () => {
      await app.goTo(".notebook");
      await app.click('button[aria-label="Settings"]');
      await app.click(".sidebar button", "Making a note");
      await app.click(`${card} button`, "Turn it on");
      await until("Downloading it", async () => {
        const { stage, problem } = await ask("speaking");
        if (problem) throw new Error(problem);
        return stage === "on";
      }, 300);
      await app.waitFor(`${card} .state`, { text: "On" });
    },
    "writes down what you say while you hold Tab": async () => {
      press("{F15}", title);
      press("%q");
      await app.goTo(".window-note textarea");
      await until("The note box being ready to type in", () => app.execute("return document.hasFocus();"));
      const words = () => app.execute("return document.querySelector('.window-note textarea').value;");
      const wrong = () => app.execute("return document.querySelector('.window-note [role=alert]')?.textContent;");
      // The note may say something already, such as that there's no position.
      const before = await wrong();
      hold(0x09, 2);
      const written = await until("Writing it down", async () => {
        const problem = await wrong();
        if (problem && problem !== before) throw new Error(problem);
        return words();
      }, 60);
      if (!/lamp flickers when it rains/i.test(written) || !/door is stuck/i.test(written)) throw new Error(`It heard: ${written}`);
      press("{ENTER}");
      await until("Saving the note", () => named(written, (note) => note.picture));
    },
    "deletes it all when you turn it off": async () => {
      await app.goTo(".notebook");
      await app.click(`${card} button`, "Turn it off");
      await app.waitFor(`${card} .state`, { text: "Off" });
      if (existsSync(join(notes, ".speech", "parakeet-v2"))) throw new Error("What was downloaded is still there");
      await app.click(".sidebar button", "Back");
    },
  };
}
