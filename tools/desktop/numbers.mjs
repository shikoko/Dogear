// A step's commands in the real app: they run in the app that's tested, which is made up (live.mjs), with a click in the
// notebook, and with their numbers in the small box, which stays open. run.mjs runs these steps between its own.
import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { liveApp } from "./live.mjs";

const PLAN = `# The lamps

- Light the lamps
  Do: Make it night: \`night 22:00\`
  Do: Light them: \`lamps on\`
  Do: Count them: \`count lamps\`
`;

/** `window` is the window that's recorded: its title, and the id of its process. `project` is the folder of its notes. */
export function numberSteps({ app, press, front, until, named, project, window }) {
  const saying = { area: "Day", runsCommands: ["night", "lamps"] };
  const live = liveApp(window.pid, saying, ({ command }) => {
    if (command.startsWith("night")) saying.area = "Night";
  });
  const plan = join(project, "plans", "lamps.md");
  const hasKeys = () => until("The small box having the keys", () => app.execute("return document.hasFocus();"));

  return {
    "runs a step's command in the app with a click in the notebook, and says why it couldn't": async () => {
      writeFileSync(plan, PLAN);
      live.start();
      await app.goTo(".notebook");
      await app.click(".sidebar button", "The lamps");
      await app.click("button", "Start");
      await app.click(".body .command.runs", "lamps on");
      await app.waitFor(".body .command.is-worked", { text: "lamps on" });
      live.problem = "It's raining.";
      await app.click(".body .command.runs", "night 22:00");
      await app.waitFor(".body .why-not", { text: `couldn't run "night 22:00": ${live.problem}` });
      const asked = live.asked.map(({ command }) => command).join();
      if (asked !== "lamps on,night 22:00") throw new Error(asked);
      [live.asked, live.problem] = [[], ""];
    },
    "runs a step's commands in the app with their numbers, and stays open": async () => {
      press("%a", window.title);
      await app.goTo(".window-note .now");
      await app.waitFor(".now .command.runs", { text: "lamps on" });
      await hasKeys();
      press("12");
      await app.waitFor(".now .command.is-worked", { text: "lamps on" });
      const asked = live.asked.map(({ command }) => command).join();
      if (asked !== "night 22:00,lamps on") throw new Error(asked);
      if (!(await app.execute("return document.hasFocus();"))) throw new Error("The small box lost the keys");
    },
    "says why the app couldn't, and gives it the keys to paste a command it doesn't run": async () => {
      live.problem = "It's raining.";
      press("1");
      await app.waitFor(".window-note [role=alert]", { text: `couldn't run "night 22:00": ${live.problem}` });
      live.problem = "";
      press("3");
      await app.waitFor(".now .command.is-copied", { text: "count lamps" });
      await until("The app having the keys", () => front() === window.title);
      if (live.asked.length !== 3) throw new Error(JSON.stringify(live.asked));
    },
    "makes a note of how the app is after a command": async () => {
      saying.area = "Day";
      press("%a", window.title);
      await hasKeys();
      press("1");
      await app.waitFor(".now .command.is-worked", { text: "night 22:00" });
      press("w");
      await app.waitFor(".window-note textarea");
      press("Too dark{ENTER}");
      const made = await until("Saving the note", () => named("Too dark", (note) => note.picture));
      if (made.place.area !== "Night" || made.place.runsCommands || made.place.ran) throw new Error(JSON.stringify(made, null, 2));
      live.stop();
      rmSync(plan);
    },
  };
}
