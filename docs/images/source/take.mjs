// Takes the readme's pictures again, from the app as it is now, with made-up notes:
//
//   npm run build
//   node docs/images/source/take.mjs [names]
//
// Without names it takes them all. It needs ffmpeg, to save them as WebP.
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { root, serve, standIn } from "./app.mjs";
import { clip } from "./clip.mjs";
import { draw } from "./draw.mjs";
import { hero } from "./hero.mjs";
import { drawing } from "./drawing.mjs";
import { numbers, plan } from "./numbers.mjs";
import { FRAMES, NOW, cloudCopy, connection, fixed, notListed, noteBox, noting, overview } from "./made-up.mjs";

const images = fileURLToPath(new URL("../", import.meta.url));
const { address, close } = await serve();
const browser = await chromium.launch();
const pictures = await draw(browser, address);
const small = { ...noteBox, picture: pictures.bench, strip: pictures.benchFrames };

/** Opens one of Dogear's windows, or the stage to put them on. */
async function open(path, width, height, { notes = noting, plans = [], box = small, scale = 2 } = {}) {
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: scale,
    locale: "en-US",
    timezoneId: "UTC",
    permissions: ["clipboard-read", "clipboard-write"],
  });
  await context.clock.setFixedTime(NOW);
  await context.addInitScript(standIn, { notes, plans, fixed: numbers, overview, connection, cloudCopy, noteBox: box, pictures, frames: FRAMES });
  const page = await context.newPage();
  page.on("pageerror", (error) => console.error(error));
  await page.goto(`${address}${path}`);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
  return page;
}

/** The round corners and the thin edge that Windows gives a window. */
const EDGE = `html { overflow: hidden; background: linear-gradient(#0000, #0000); }
body { height: 100vh; clip-path: inset(0 round 9px); }
body::after { content: ""; position: fixed; inset: 0; border: 1px solid #2f3542; border-radius: 9px; pointer-events: none; }`;

async function save(page, name, { window = true } = {}) {
  if (window) await page.addStyleTag({ content: EDGE });
  // Away from everything, so that nothing looks hovered over.
  await page.mouse.move(2, page.viewportSize().height - 2);
  await page.waitForTimeout(250);
  const input = await page.screenshot({ omitBackground: true });
  const webp = ["-c:v", "libwebp", "-lossless", "1", "-compression_level", "6", "-quality", "90"];
  execFileSync("ffmpeg", ["-v", "error", "-y", "-i", "-", ...webp, join(images, `${name}.webp`)], { input });
  await page.context().close();
}

const openAll = (page) => page.getByRole("button", { name: /^All \d/ }).click();

const takes = {
  async home() {
    await save(await open("/", 1240, 740, { plans: [plan] }), "home");
  },
  async statistics() {
    const page = await open("/", 1240, 730, { plans: [plan] });
    await page.getByRole("navigation").getByRole("button", { name: "Statistics" }).click();
    await save(page, "statistics");
  },
  async notebook() {
    // Tall enough for all of the open note.
    const page = await open("/", 1240, 856);
    await openAll(page);
    await page.getByRole("button", { name: /The bench is blocking the door/ }).click();
    await save(page, "notebook");
  },
  async "check-this"() {
    const page = await open("/", 1240, 800, { notes: fixed });
    await page.getByRole("button", { name: /^Check this/ }).click();
    await save(page, "check-this");
  },
  async settings() {
    const page = await open("/", 1100, 480);
    await page.getByRole("button", { name: "Settings" }).click();
    await save(page, "settings");
  },
  async "not-listed"() {
    await save(await open("/?window=note", 440, 212, { box: notListed, scale: 3 }), "not-listed", { window: false });
  },
  async talk() {
    const page = await open("/?window=note", 440, 212, { box: { ...small, picture: pictures.light, talk: true }, scale: 3 });
    await page.keyboard.down("Tab");
    await page.getByRole("img", { name: "Listening" }).waitFor();
    await save(page, "talk", { window: false });
  },
  "draw-on-it": async () => save(await drawing(open, pictures), "draw-on-it", { window: false }),
  hero: async () => save(await hero(open, pictures, root), "hero", { window: false }),
  clip: () => clip(open, join(images, "make-a-note.webp")),
};

try {
  const asked = process.argv.slice(2);
  for (const name of asked.length ? asked : Object.keys(takes)) {
    if (!takes[name]) throw new Error(`There's no picture called ${name}. There are ${Object.keys(takes).join(", ")}.`);
    await takes[name]();
    console.log(`Took ${name}.`);
  }
} finally {
  await browser.close();
  close();
}
