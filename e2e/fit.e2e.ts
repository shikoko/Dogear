import { expect, type Page, test } from "@playwright/test";
import { part } from "../src/testPlan";
import { NOTE_BOX, PLAN, step } from "./made-up";
import { cutOff, openPage, sent } from "./stand-in";

const walk = [
  part("do", "Go to the bakery"),
  part("do", "Make it day", ["day 14:30"]),
  part("do", "Fill the queue", ["queue fill 12"]),
  part("wait", "until the queue reaches the door"),
  part("do", "Walk to the kitchen through the people, without pushing the bench"),
  part("see", "They step aside, and nobody ends up inside the counter"),
  part("see", "You're in the kitchen within 10 seconds, and the queue closes behind you"),
];
const steps = [
  step("The bench is gone"),
  step("Walk past a full queue", { parts: walk }),
  step("Walk past it all day", { parts: [...walk, ...walk, ...walk, ...walk] }),
  step("Try all the weather", { commands: Array.from({ length: 9 }, (_, at) => `weather rain ${at}`) }),
  step("The well is full"),
];
const plan = { ...PLAN, before: {}, sections: [{ name: "The bakery", about: "", steps }], on: steps[0]!.key };

const tall = (page: Page) => page.evaluate(() => window.innerHeight);
/** How much of the step is out of sight. */
const hidden = (page: Page) => page.locator(".what").evaluate((it) => it.scrollHeight - it.clientHeight);
const shows = (page: Page, words: string) => expect(page.locator(".note:not(.resizing) .what")).toContainText(words);

async function open(page: Page, on = plan.on) {
  await page.setViewportSize({ width: 520, height: 212 });
  const shown = { ...structuredClone(plan), on };
  await openPage(page, { label: "note", noteBox: { ...NOTE_BOX, plan: shown, project: "Lantern" }, plans: [shown] });
}

test("the small box is as tall as its step", async ({ page }) => {
  await open(page);
  await shows(page, "The bench is gone");
  expect(await tall(page)).toBe(212);
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => tall(page)).toBeGreaterThan(260);
  await shows(page, "Walk past a full queue");
  expect(await hidden(page)).toBe(0);
  expect(await cutOff(page)).toEqual([]);
  // Clicking in the app adds a line to the box. There's just room for it, so the box keeps its size.
  const [asked, height] = [(await sent(page)).length, await tall(page)];
  await page.evaluate(() => {
    document.hasFocus = () => false;
    window.dispatchEvent(new Event("blur"));
  });
  await expect(page.locator(".no-keys")).toBeVisible();
  expect(await hidden(page)).toBe(0);
  expect(await page.evaluate(() => document.querySelector(".what")!.clientHeight - document.querySelector<HTMLElement>(".all")!.offsetHeight)).toBeLessThan(3);
  expect([(await sent(page)).length, await tall(page)]).toEqual([asked, height]);
  await page.keyboard.press("ArrowLeft");
  await expect.poll(() => tall(page)).toBe(212);
  await shows(page, "The bench is gone");
});

test("a very long step takes half of the screen, and scrolls a little at a time", async ({ page }) => {
  await open(page, steps[2]!.key);
  await expect.poll(() => tall(page)).toBe(520);
  await shows(page, "Walk past it all day");
  const what = page.locator(".what");
  await what.hover();
  await page.mouse.wheel(0, 100);
  const far = () => what.evaluate((it) => it.scrollTop / it.clientHeight);
  await expect.poll(far).toBeGreaterThan(0);
  expect(await far()).toBeLessThan(0.3);
});

test("all nine commands of a step are in sight", async ({ page }) => {
  await open(page, steps[3]!.key);
  await shows(page, "Try all the weather");
  await expect(page.locator(".command")).toHaveCount(9);
  for (const command of await page.locator(".command").all()) await expect(command).toBeInViewport({ ratio: 1 });
  expect(await page.locator(".commands").evaluate((it) => it.scrollHeight - it.clientHeight)).toBe(0);
});

test("the box has a note's size again for what's wrong at a step, and is ready to type in", async ({ page }) => {
  await open(page, steps[1]!.key);
  await expect.poll(() => tall(page)).toBeGreaterThan(260);
  await shows(page, "Walk past a full queue");
  await page.keyboard.press("w");
  await expect(page.getByLabel("What's wrong?")).toBeFocused();
  await page.keyboard.type("They push me");
  await expect.poll(() => tall(page)).toBe(212);
  await expect(page.getByLabel("What's wrong?")).toHaveValue("They push me");
  await page.keyboard.press("Escape");
  await expect.poll(() => tall(page)).toBeGreaterThan(260);
  await shows(page, "Walk past a full queue");
});

test("the box stays as it is, and shows, if its window can't change", async ({ page }) => {
  await page.setViewportSize({ width: 520, height: 212 });
  const shown = { ...plan, on: steps[1]!.key };
  await openPage(page, { label: "note", noteBox: { ...NOTE_BOX, plan: shown }, plans: [shown], fails: { fit_note: "No window" } });
  await expect.poll(async () => (await sent(page)).filter(([command]) => command === "fit_note").length).toBe(1);
  await shows(page, "Walk past a full queue");
  expect(await hidden(page)).toBeGreaterThan(0);
  await page.waitForTimeout(500);
  expect((await sent(page)).filter(([command]) => command === "fit_note")).toHaveLength(1);
});
