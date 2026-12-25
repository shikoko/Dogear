// The moving picture: making a note in the made-up game, and copying it for Claude.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { town } from "./lantern-town.mjs";
import { BENCH, noting } from "./made-up.mjs";

const RATE = 15;
const END = 15;
const STYLE = `
.stage { position: relative; width: 1040px; height: 660px; overflow: hidden; border-radius: 12px; background: #0a0c11; }
.game, .stage iframe { position: absolute; top: 0; left: 0; border: 0; color-scheme: dark; }
.game { width: 1040px; height: 612px; overflow: hidden; }
.game svg { width: 1088px; height: 612px; margin-left: -30px; }
.stage iframe { visibility: hidden; }
#note { left: 16px; top: 384px; width: 440px; height: 212px; }
#notebook { box-sizing: border-box; width: 1040px; height: 612px; padding: 0 10px; background: #0a0c11; }
.said { position: absolute; left: 0; right: 0; bottom: 0; height: 48px; display: flex; align-items: center; justify-content: center; gap: 12px; font-size: 19px; color: var(--text); background: #0a0c11; }
.said kbd { padding: 4px 10px; font-size: 16px; color: var(--accent-ink); background: var(--accent); }
.said kbd:empty { display: none; }
#pointer { position: absolute; z-index: 1; width: 22px; visibility: hidden; filter: drop-shadow(0 1px 2px #000); }`;

const PAGE = `<div class="stage"><div class="game"></div><iframe id="note" src="/?window=note"></iframe><iframe id="notebook" src="/"></iframe>
<svg id="pointer" viewBox="0 0 22 30"><path d="M2 2V24L8 18.500L12 28L16 26.300L12 17H20Z" fill="#fff" stroke="#111" stroke-width="1.500"/></svg>
<div class="said"><kbd></kbd><span></span></div></div>`;

/** What's said under it, from which second, and the key that's pressed. */
const SAID = [
  [0, "", "You're using an app, and something's wrong"],
  [3.2, "Alt+Q", "Press the shortcut"],
  [4.8, "Alt+Q", "Press it again to keep the video too"],
  [6.2, "", "Type what's wrong"],
  [9, "Enter", "Save it, and carry on"],
  [11, "", "Give it to Claude"],
];

/** From 0 to 1 between two moments, slower at both ends. */
const between = (time, from, to) => {
  const part = Math.min(1, Math.max(0, (time - from) / (to - from)));
  return part * part * (3 - 2 * part);
};

/** In from the right, stopped by the bench, and off again once the note is saved. */
function person(time) {
  if (time < 2.4) return { x: 950 + (2.4 - time) * 230, facing: -1, step: time * 1.7 };
  if (time < 9.3) return {};
  return { x: 950 + (time - 9.3) * 230, facing: 1, step: (time - 9.3) * 1.7 };
}

/** Without what the game tells about itself, the open note is short enough to show all of it. */
const short = noting.map((it) => ({ ...it, note: { ...it.note, branch: "", place: {} } }));

export async function clip(open, file) {
  const page = await open("/stage", 1040, 660, { notes: short, scale: 1.5 });
  await page.addStyleTag({ content: STYLE });
  await page.evaluate((html) => (document.body.innerHTML = html), PAGE);
  const note = page.frameLocator("#note");
  const notebook = page.frameLocator("#notebook");
  const text = note.getByRole("textbox");
  await text.waitFor({ state: "attached" });
  // The caret doesn't blink: the pictures aren't taken at an even pace.
  await text.evaluate((it) => (it.style.caretAnimation = "manual"));
  // It opens on Home.
  const all = notebook.getByRole("button", { name: /^All \d/, includeHidden: true });
  await all.waitFor({ state: "attached" });
  await all.evaluate((it) => it.click());
  await notebook.getByText(BENCH).first().waitFor({ state: "attached" });

  const show = (id, on) => page.evaluate(([id, on]) => (document.getElementById(id).style.visibility = on ? "visible" : "hidden"), [id, on]);
  const copy = notebook.getByRole("button", { name: "Copy for Claude" });
  let pointed = { x: 0, y: 0 };
  /** What happens once, and when. */
  const steps = [
    [3.4, async () => (await show("note", true), text.focus())],
    [5, () => note.locator(".switch").evaluate((it) => it.click())],
    ...[...BENCH].map((letter, i) => [6.4 + i * 0.075, () => page.keyboard.type(letter)]),
    [9.3, () => show("note", false)],
    [11, async () => {
      await notebook.getByRole("button", { name: BENCH }).evaluate((it) => it.click());
      await show("notebook", true);
    }],
    [11.5, async () => {
      // The click would scroll to it, and the pointer would be somewhere else.
      const fits = await copy.evaluate((it) => it.getBoundingClientRect().bottom < innerHeight);
      if (!fits) throw new Error("The button isn't in view: the open note has grown, and has to be made to fit.");
      const box = await copy.boundingBox();
      pointed = { x: box.x + box.width * 0.6, y: box.y + box.height * 0.4 };
      await show("pointer", true);
    }],
    [12.8, () => copy.click()],
  ];

  const folder = mkdtempSync(join(tmpdir(), "dogear-clip-"));
  try {
    for (let frame = 0; frame < END * RATE; frame++) {
      const time = frame / RATE;
      while (steps.length && steps[0][0] <= time) await steps.shift()[1]();
      const [, key, said] = SAID.findLast(([from]) => from <= time);
      const near = between(time, 11.5, 12.6);
      await page.evaluate(
        ({ game, key, said, x, y }) => {
          if (game) document.querySelector(".game").innerHTML = game;
          document.querySelector(".said kbd").textContent = key;
          document.querySelector(".said span").textContent = said;
          document.getElementById("pointer").style.translate = `${x}px ${y}px`;
        },
        { game: time < 11 && town(person(time)), key, said, x: pointed.x + (1 - near) * 260, y: pointed.y + (1 - near) * 90 },
      );
      const name = `${String(frame).padStart(4, "0")}.png`;
      await page.screenshot({ path: join(folder, name), omitBackground: true, caret: "initial" });
    }
    const webp = ["-c:v", "libwebp_anim", "-quality", "82", "-compression_level", "5", "-loop", "0"];
    execFileSync("ffmpeg", ["-v", "error", "-y", "-framerate", String(RATE), "-i", join(folder, "%04d.png"), ...webp, file]);
  } finally {
    rmSync(folder, { recursive: true });
    await page.context().close();
  }
}
