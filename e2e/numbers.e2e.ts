import { expect, type Page, test } from "@playwright/test";
import { NOTE_BOX, NOTES, OVERVIEW, PLAN, step } from "./made-up";
import { cutOff, openPage, sent } from "./stand-in";

const part = (what: "do" | "see" | "message", text: string, commands: string[] = []) => ({ what, text, menu: [], commands, new: false });
const lantern = { project: "Lantern", version: "0.4.12", takesYouThere: true, runsCommands: ["day", "shop", "weather", "teleport"] };
const LONG = "teleport -134234.5 -185501.25 11661 pitch -12 yaw 94 near the old well";

const STEPS = {
  "with a line for each": step("Get to your kitchen past a full queue", {
    commands: [],
    parts: [
      part("do", "Go to your shop: press T (Go there)"),
      part("do", "Make it day", ["day 14:30"]),
      part("do", "Open the shop", ["shop open"]),
      part("do", "Look at the queue", [LONG]),
      part("do", "Count the lamps", ["lamps count"]),
      part("see", "Nobody stands in the kitchen's door"),
    ],
  }),
  "with only commands": step("Look at the lamps in the rain", { commands: ["weather rain", "weather clear", "lamps count"] }),
  "with a long command": step("Look at the well", { commands: [LONG, "day 14:30"] }),
};

async function open(page: Page, on: keyof typeof STEPS, more: Partial<Parameters<typeof openPage>[1]> = {}) {
  await page.setViewportSize({ width: 520, height: 212 });
  const plan = { ...PLAN, sections: [{ name: "", about: "", steps: [STEPS[on]] }], before: {}, on: STEPS[on].key };
  await openPage(page, { label: "note", noteBox: { ...NOTE_BOX, plan, project: "Lantern", running: [lantern] }, plans: [plan], ...more });
  await expect(page.locator(".what")).toContainText(STEPS[on].text);
  // The keys work from the moment after it's drawn.
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => setTimeout(done))));
}
const asked = async (page: Page) =>
  (await sent(page)).filter(([command]) => /^(run_in_app|back_to_app|discard_note)$/.test(command)).map(([command, args]) => (command === "run_in_app" ? (args as { command: string }).command : command));

for (const kind of Object.keys(STEPS) as (keyof typeof STEPS)[]) {
  test(`a step ${kind} shows all of a command that the app runs`, async ({ page }) => {
    await open(page, kind);
    const all = page.locator(".command.runs");
    expect(await all.count()).toBeGreaterThan(0);
    for (const one of await all.all()) {
      await one.evaluate((it) => it.scrollIntoView({ block: "center" }));
      await expect(one).toBeInViewport({ ratio: 1 });
      const [around, words] = [await one.boundingBox(), await one.locator("code").boundingBox()];
      expect(words!.y).toBeGreaterThanOrEqual(around!.y);
      expect(words!.y + words!.height).toBeLessThanOrEqual(around!.y + around!.height);
      expect(words!.x + words!.width).toBeLessThanOrEqual(around!.x + around!.width);
    }
    expect(await cutOff(page)).toEqual([]);
    await expect(page.locator("footer")).toBeInViewport({ ratio: 1 });
  });
}

test("one number after another runs its command, and the box stays open", async ({ page }) => {
  await open(page, "with a line for each");
  for (const key of ["1", "2", "3"]) await page.keyboard.press(key);
  await expect(page.locator(".command.is-worked")).toHaveCount(3);
  await expect(page.locator(".command.is-worked").last()).toBeInViewport({ ratio: 1 });
  expect(await asked(page)).toEqual(["day 14:30", "shop open", LONG]);
  expect(await cutOff(page)).toEqual([]);
});

test("a command that the app doesn't run is copied, and the box stays open", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await open(page, "with a line for each");
  await page.keyboard.press("4");
  await expect(page.getByRole("button", { name: "Copied lamps count" })).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("lamps count");
  expect(await asked(page)).toEqual(["back_to_app"]);
});

test("it says why the app couldn't run a command", async ({ page }) => {
  const why = "Lantern couldn't run \"day 14:30\": You're in the main menu.";
  await open(page, "with a line for each", { fails: { run_in_app: why } });
  await page.keyboard.press("1");
  await expect(page.getByRole("alert")).toHaveText(why);
  await expect(page.getByRole("alert")).toBeInViewport({ ratio: 1 });
  await expect(page.locator(".command.is-running")).toHaveCount(0);
});

async function openNotebook(page: Page, on: keyof typeof STEPS, more: Partial<Parameters<typeof openPage>[1]> = {}) {
  const plan = { ...PLAN, sections: [{ name: "", about: "", steps: [STEPS[on]] }], before: {}, on: STEPS[on].key };
  await openPage(page, { label: "notebook", overview: { ...OVERVIEW, running: [lantern] }, notes: NOTES, plans: [plan], ...more });
  await page.getByRole("navigation").getByRole("button", { name: /^Rainy evenings/ }).first().click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(STEPS[on].text);
}

for (const kind of Object.keys(STEPS) as (keyof typeof STEPS)[]) {
  test(`the notebook shows all of a command that the app runs, in a step ${kind}`, async ({ page }) => {
    for (const [width, height] of [[760, 480], [1100, 740]] as const) {
      await page.setViewportSize({ width, height });
      await openNotebook(page, kind);
      const all = page.locator(".body .command.runs");
      expect(await all.count()).toBeGreaterThan(0);
      for (const one of await all.all()) {
        const [around, words] = [await one.boundingBox(), await one.locator("code").boundingBox()];
        expect(words!.y).toBeGreaterThanOrEqual(around!.y);
        expect(words!.y + words!.height).toBeLessThanOrEqual(around!.y + around!.height);
        expect(words!.x + words!.width).toBeLessThanOrEqual(around!.x + around!.width);
      }
      expect(await cutOff(page)).toEqual([]);
      expect(await page.locator(".plan .open .body").evaluate((it) => it.scrollWidth - it.clientWidth)).toBe(0);
    }
  });
}

test("a click in the notebook runs a command in the app, and copies one that the app doesn't run", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await openNotebook(page, "with a line for each");
  await page.getByRole("button", { name: "Run day 14:30 in the app" }).click();
  await page.getByRole("button", { name: "Run shop open in the app" }).click();
  await expect(page.locator(".body .command.is-worked")).toHaveCount(2);
  await page.getByRole("button", { name: "Copy lamps count" }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("lamps count");
  expect(await asked(page)).toEqual(["day 14:30", "shop open"]);
});

test("the notebook says under a command why the app couldn't run it", async ({ page }) => {
  const why = "Lantern couldn't run \"day 14:30\": You're in the main menu.";
  await openNotebook(page, "with a line for each", { fails: { run_in_app: why } });
  await page.getByRole("button", { name: "Run day 14:30 in the app" }).click();
  await expect(page.locator("li", { hasText: "Make it day" }).getByRole("alert")).toHaveText(why);
  expect(await cutOff(page)).toEqual([]);
});
