// Draws the made-up apps once, as the pictures and frames that the notes have.
import { FRAMES } from "./made-up.mjs";
import { paintbox, town } from "./lantern-town.mjs";

/** Where they are, `seconds` before the shortcut: in from the right, then stopped by the bench. */
export function walking(seconds) {
  const x = Math.max(950, 950 + (seconds - 2.5) * 95);
  return { x, step: x > 950 ? x / 90 : 0 };
}

const LIGHT = { lampAt: 1085, benchAt: null, x: 420, facing: 1 };
const STILLS = {
  bench: town(),
  benchFixed: town({ benchAt: 838, x: 640, facing: 1 }),
  light: town({ ...LIGHT, reach: 430 }),
  lightFixed: town({ ...LIGHT, reach: 130 }),
  bag: town({ open: "cut" }),
  bagFixed: town({ open: "whole" }),
  rain: town({ open: "whole", raining: true }),
  layers: paintbox({ jumped: true }),
  layersFixed: paintbox(),
};

/** Every picture as a data address, by the names the notes have in made-up.mjs. */
export async function draw(browser, address) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  await page.goto(`${address}/stage`);
  await page.evaluate(() => document.fonts.load("600 28px 'Google Sans Variable'"));
  const shoot = async (svg) => {
    await page.evaluate((svg) => (document.body.innerHTML = svg), svg);
    return `data:image/jpeg;base64,${(await page.screenshot({ type: "jpeg", quality: 90 })).toString("base64")}`;
  };
  const pictures = {};
  for (const [name, svg] of Object.entries(STILLS)) pictures[name] = await shoot(svg);
  const seconds = FRAMES.map((name) => Number(/-([\d.]+)s/.exec(name)[1]));
  pictures.benchFrames = [];
  for (const ago of seconds) pictures.benchFrames.push(await shoot(town(walking(ago))));
  pictures.lightFrames = [];
  for (const ago of seconds) {
    pictures.lightFrames.push(await shoot(town({ ...LIGHT, reach: 430, x: LIGHT.x - ago * 38, step: ago * 0.7 })));
  }
  pictures["lanterntown.exe"] = pictures.bench;
  pictures["paintbox.exe"] = pictures.layersFixed;
  await page.close();
  return pictures;
}
