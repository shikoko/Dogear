import { expect, type Page, test } from "@playwright/test";
import { part } from "../src/testPlan";
import { NOTE_BOX, NOTES, OVERVIEW, PLAN, step } from "./made-up";
import { cutOff, openPage, sent } from "./stand-in";

const there = (command: string) => part("there", "", [command]);
const baker = step("Go to the baker from the harbour", {
  parts: [
    part("do", "Go to the harbour"),
    there("go -134234.5 -185501.25 11661 94 -12"),
    part("do", "Make it night", ["day 22:00"]),
    part("do", "Go to the baker"),
    there("go baker"),
    part("do", "Send them to the back room", ["send baker back"]),
    part("do", "Go to them again"),
    there("go baker"),
    part("see", "They light the lamp beside the oven"),
  ],
});
const well = step("Look down the well", { parts: [there("go 1 2 3")] });
const plan = { ...PLAN, sections: [{ name: "The bakery", about: "", steps: [baker, well] }], before: {}, on: baker.key };
const lantern = { project: "Lantern", version: "0.4.12", takesYouThere: true, runsCommands: ["go", "day"] };
const all = (page: Page) => page.locator(".places .there");
const been = (page: Page) => page.locator(":is(.there, .command).is-worked");
const asked = async (page: Page) =>
  (await sent(page)).filter(([command]) => /^(take_me_to|back_to_app|discard_note)$/.test(command)).map(([command, args]) => (command === "take_me_to" ? args : command));

async function openNotebook(page: Page, running = [lantern]) {
  await openPage(page, { label: "notebook", overview: { ...OVERVIEW, running }, notes: NOTES, plans: [plan] });
  await page.getByRole("navigation").getByRole("button", { name: /^Rainy evenings/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(baker.text);
}
async function openBox(page: Page, on = baker, running = [lantern]) {
  await page.setViewportSize({ width: 520, height: 212 });
  const shown = { ...plan, on: on.key };
  await openPage(page, { label: "note", noteBox: { ...NOTE_BOX, plan: shown, project: "Lantern", running }, plans: [shown] });
  await expect(page.locator(".note:not(.resizing) .what")).toContainText(on.text);
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => setTimeout(done))));
}

for (const [width, height] of [[760, 480], [1100, 740]] as const) {
  test(`each place of a step has its button in its line, at ${width} x ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openNotebook(page);
    await expect(all(page)).toHaveCount(3);
    for (const one of await all(page).all()) await expect(one.getByText("Go there")).toBeVisible();
    await expect(page.locator(".plan .open")).not.toContainText("go baker");
    expect(await cutOff(page)).toEqual([]);
    const wide = () => all(page).evaluateAll((them) => them.map((it) => Math.round(it.getBoundingClientRect().width)));
    const [first] = await wide();
    for (const went of [1, 2, 3]) {
      await page.keyboard.press("t");
      await expect(been(page)).toHaveCount(went);
    }
    expect((await asked(page)).map((it) => (it as { command: string }).command)).toEqual(baker.parts.filter((it) => it.what === "there").map((it) => it.commands[0]));
    // After the last, T starts again. Its key is on the button that it's for.
    await expect(all(page).first().locator("kbd")).toBeVisible();
    expect((await wide())[0]).toBe(first);
  });
}

test("the ticks are still there when you come back to the step", async ({ page }) => {
  await openNotebook(page);
  await page.keyboard.press("t");
  await expect(been(page)).toHaveCount(1);
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(well.text);
  await page.keyboard.press("ArrowLeft");
  await expect(been(page)).toHaveCount(1);
});

test("the small box goes from place to place, and stays open", async ({ page }) => {
  await openBox(page);
  await expect(page.locator(".command")).toHaveText(["1 Go there", "2 day 22:00", "3 Go there", "4 send baker back", "5 Go there"]);
  // The box grows a moment after the step shows.
  await expect.poll(() => page.locator(".what").evaluate((it) => it.scrollHeight - it.clientHeight)).toBe(0);
  for (const went of [1, 2]) {
    await page.keyboard.press("t");
    await expect(been(page)).toHaveCount(went);
  }
  await page.keyboard.press("5");
  await expect(been(page)).toHaveCount(3);
  expect(await cutOff(page)).toEqual([]);
  const places = ["go -134234.5 -185501.25 11661 94 -12", "go baker", "go baker"];
  expect(await asked(page)).toEqual(places.map((command) => ({ project: "Lantern", command, stays: true })));
});

test("the small box closes once you're at the only place of a step", async ({ page }) => {
  await openBox(page, well);
  await page.keyboard.press("t");
  await expect.poll(() => asked(page)).toEqual([{ project: "Lantern", command: "go 1 2 3", stays: false }, "discard_note"]);
});

test("a place is copied for an app that can't go there", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await openBox(page, baker, [{ ...lantern, runsCommands: [] }]);
  await expect(page.locator(".command")).toHaveText(["1 Go there", "2 day 22:00", "3 Copy spot", "4 send baker back", "5 Copy spot"]);
  await page.keyboard.press("3");
  await expect(page.getByRole("button", { name: "3 Copied" })).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("go baker");
  expect(await asked(page)).toEqual(["back_to_app"]);
  expect(await cutOff(page)).toEqual([]);
});
