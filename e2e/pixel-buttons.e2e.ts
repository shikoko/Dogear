import { type Browser, chromium, expect, type Page, test } from "@playwright/test";
import { CLOUD, CONNECTION, NOTES, OVERVIEW, PLAN } from "./made-up";
import { openPage } from "./stand-in";

/** Something in a button, and how far its middle is under the button's, in pixels of the screen. */
interface Part {
  button: string;
  part: string;
  low: number;
}

/** Looks at the picture of the page: where something is drawn isn't always where the browser says it is. */
async function parts(page: Page, scale: number): Promise<Part[]> {
  const picture = (await page.screenshot({ scale: "device" })).toString("base64");
  return page.evaluate(
    async ({ picture, scale }) => {
      const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${picture}`)).blob());
      const canvas = new OffscreenCanvas(image.width, image.height).getContext("2d")!;
      canvas.drawImage(image, 0, 0);
      const { data, width } = canvas.getImageData(0, 0, image.width, image.height);
      const light = (x: number, y: number) => [0, 1, 2].reduce((sum, i) => sum + data[(y * width + x) * 4 + i], 0) / 3;

      /** The middle of the rows, from the first to the last that isn't the button's own colour. */
      function middle(left: number, wide: number, top: number, bottom: number, own: number) {
        const rows: number[] = [];
        for (let y = top; y < bottom; y++) {
          for (let x = Math.floor(left); x < Math.ceil(left + wide); x++) rows[y - top] = Math.max(rows[y - top] ?? 0, Math.abs(light(x, y) - own));
        }
        const drawn = Math.max(...rows) * 0.25;
        const last = rows.length - [...rows].reverse().findIndex((it) => it > drawn);
        return (rows.findIndex((it) => it > drawn) + last) / 2;
      }

      const found: Part[] = [];
      for (const button of document.querySelectorAll(".pixel")) {
        const box = button.getBoundingClientRect();
        const cutOff = !button.contains(document.elementFromPoint(box.left + box.width / 2, box.top + 4)) ||
          !button.contains(document.elementFromPoint(box.left + box.width / 2, box.bottom - 4));
        if (box.height === 0 || cutOff) continue;
        // Where its own colour begins and ends, near its right side, where there's nothing on it.
        const right = Math.round((box.right - 10) * scale);
        const own = light(right, Math.round((box.top + 6) * scale));
        const isIts = (y: number) => Math.abs(light(right, y) - own) < 3;
        let [top, bottom] = [Math.round((box.top + 6) * scale), Math.round((box.top + 6) * scale)];
        while (isIts(top - 1)) top--;
        while (isIts(bottom)) bottom++;
        const letters = [...button.querySelectorAll(".caps, kbd")].flatMap((it) => {
          const words = document.createTreeWalker(it, NodeFilter.SHOW_TEXT).nextNode();
          if (!words || it.getClientRects().length === 0 || getComputedStyle(it).visibility === "hidden" || Number(getComputedStyle(it).opacity) < 1) return [];
          const range = document.createRange();
          range.setStart(words, 0);
          range.setEnd(words, 1);
          return [{ part: it.localName, at: range.getBoundingClientRect() }];
        });
        const pictures = [...button.querySelectorAll("svg")].map((it) => ({ part: "svg", at: it.getBoundingClientRect() }));
        for (const { part, at } of [...pictures, ...letters]) {
          const inside = part === "kbd" ? light(Math.round((at.left - 2) * scale), Math.round((at.top + at.height / 2) * scale)) : own;
          const from = part === "kbd" ? [Math.round(at.top * scale), Math.round(at.bottom * scale)] : [top + 3, bottom - 3];
          const low = from[0] - top + middle(at.left * scale, at.width * scale, from[0], from[1], inside) - (bottom - top) / 2;
          found.push({ button: button.textContent, part, low });
        }
      }
      return found;
    },
    { picture, scale },
  );
}

async function look(browser: Browser, scale: number, open: (page: Page) => Promise<void>) {
  const context = await browser.newContext({ viewport: null });
  const page = await context.newPage();
  await open(page);
  await page.evaluate(() => document.fonts.ready);
  const all: Part[] = [];
  // Wherever the buttons stand between two pixels.
  for (const down of [0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.9]) {
    await page.addStyleTag({ content: `main { position: relative; top: ${down}px }` });
    all.push(...(await parts(page, scale)));
  }
  await context.close();
  return all;
}

for (const scale of [1, 1.5]) {
  test(`the words are in the middle of each button at ${scale * 100}%`, async () => {
    const browser = await chromium.launch({ args: [`--force-device-scale-factor=${scale}`, "--window-size=1200,1000"] });
    const others = { connection: CONNECTION, cloud_copy: CLOUD };
    const notebook = { label: "notebook" as const, overview: OVERVIEW, notes: NOTES, others };
    const settingsPage = (name: string) =>
      look(browser, scale, async (page) => {
        await openPage(page, notebook);
        await page.getByRole("button", { name: "Settings" }).click();
        await page.getByRole("button", { name: new RegExp(`^${name}`) }).click();
        await page.locator(".settings .pixel").first().waitFor();
      });
    const all = [
      ...(await settingsPage("Your AI")),
      ...(await settingsPage("Cloud copy")),
      ...(await settingsPage("Updates")),
      ...(await look(browser, scale, async (page) => {
        await openPage(page, notebook);
        await page.getByRole("button", { name: /^All \d/ }).click();
      })),
      ...(await look(browser, scale, (page) => openPage(page, notebook))),
      ...(await look(browser, scale, async (page) => {
        await openPage(page, { ...notebook, plans: [PLAN] });
        await page.getByRole("navigation").getByRole("button", { name: /^Rainy evenings/ }).first().click();
      })),
    ];
    await browser.close();
    if (process.env.SHOW) for (const it of all) console.log(scale, it.part, it.button, it.low);
    expect(all.length).toBeGreaterThan(20);
    expect(all.filter(({ low }) => Math.abs(low) > 0.5)).toEqual([]);
  });
}
