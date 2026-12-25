import { expect, type Page, test } from "@playwright/test";
import type { Listed } from "../src/api";
import type { Plan, Step } from "../src/planApi";
import { NOTES, NOTE_BOX, OVERVIEW, PLAN } from "./made-up";
import { menu, part } from "../src/testPlan";
import { cutOff, openPage } from "./stand-in";

const [plain] = PLAN.sections[0]!.steps as [Step];
const long: Step = {
  ...plain,
  key: "fill the puddles",
  text: "Fill the puddles in the square behind the bakery",
  parts: [
    menu("Tools", "Lantern Town", "Weather and Seasons", "Evening Rain in the Square", "Fill the Puddles and Close This Very Long Menu Again"),
    part("wait", "until the bar is full"),
    part("see", "a window says how many puddles it filled, and how long it took"),
    part("see", "the square opens, and `stat wet` says 1"),
  ],
  commands: ["stat wet"],
  again: "",
};
const walk = (turn: number, note: string): Step => ({ ...long, key: `walk ${turn}`, text: "Walk up to the bakery", parts: [menu("Tools", "Bakery")], commands: [], turn, of: 2, note });
const plan: Plan = { ...PLAN, before: {}, on: long.key, sections: [{ name: "The square", about: "Before the shops open.", steps: [long, walk(1, "1"), walk(2, "2")] }] };
const notes: Listed[] = NOTES.map((it) => ({ ...it, project: PLAN.project, note: { ...it.note, status: "check", fix: "Added a lamp by the well.", fixPicture: "fix.png" } }));

async function openPlan(page: Page, shown = plan) {
  await openPage(page, { label: "notebook", overview: OVERVIEW, notes, plans: [shown] });
  await page.getByRole("navigation").getByRole("button", { name: /^Rainy evenings/ }).first().click();
}

for (const [width, height] of [[760, 480], [1100, 740], [1920, 1080]] as const) {
  test(`a step's menu and its notes fit at ${width} x ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openPlan(page);
    await expect(page.locator(".menu-path li")).toHaveCount(5);
    const inside = () => page.locator(".plan .open .body").evaluate((it) => it.scrollWidth - it.clientWidth);
    expect(await inside()).toBe(0);
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: "Is your note fixed? 1 of 2" })).toBeVisible();
    expect(await inside()).toBe(0);
    expect(await cutOff(page)).toEqual([]);
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: "Is your note fixed? 2 of 2" })).toBeVisible();
    await page.locator(".other-note").click();
    await expect(page.getByRole("heading", { name: "Is your note fixed? 1 of 2" })).toBeVisible();
  });
}

test("a step still says which note it checked once that's deleted", async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 480 });
  const steps = [walk(1, "2026-11-20 184210 donaudampfschifffahrtsgesellschaftskapitan-cant"), walk(2, "2")];
  await openPlan(page, { ...plan, on: "walk 1", sections: [{ name: "The square", about: "", steps }], answers: { "walk 1": { verdict: "done" } } });
  const step = page.locator(".note-at-step");
  await expect(step).toContainText("Donaudampfschifffahrtsgesellschaftskapitan cant");
  await expect(step).toContainText("This note is deleted.");
  expect(await cutOff(page)).toEqual([]);
  await page.locator(".other-note").click();
  await expect(page.getByRole("heading", { name: "Is your note fixed? 2 of 2" })).toBeVisible();
  await expect(page.locator(".other-note")).toContainText("Donaudampf");
  expect(await cutOff(page)).toEqual([]);
});

test("the small box shows the menu, and the rest can be scrolled to", async ({ page }) => {
  await page.setViewportSize({ width: 520, height: 212 });
  // It only scrolls when the box can't get any taller.
  await openPage(page, { label: "note", noteBox: { ...NOTE_BOX, plan, project: "Lantern" }, plans: [plan], fails: { fit_note: "There's no room" } });
  const step = page.locator(".what");
  await expect(step).toContainText("Fill the puddles");
  await expect(page.getByText("until the bar is full")).toBeVisible();
  expect(await step.evaluate((it) => it.scrollWidth - it.clientWidth)).toBe(0);
  // It fades out where there's more, and not at the end.
  const fade = () => step.evaluate((it) => parseFloat(getComputedStyle(it).getPropertyValue("--fade")));
  expect(await fade()).toBeGreaterThan(0);
  await step.evaluate((it) => it.scrollTo(0, it.scrollHeight));
  await expect(page.getByText("The square opens")).toBeInViewport();
  await expect.poll(fade).toBe(0);
});

const well: Step = {
  ...plain,
  key: "draw water",
  text: "Draw water from the well",
  commands: [],
  again: "",
  parts: [
    part("do", "Go to the old well behind the bakery, on the side where the cat sleeps", ["teleport -134234.5 -185501.25 11661 pitch -12 yaw 94"]),
    part("do", "Make the moon full", ["moon full"]),
    part("do", "Lower the bucket"),
    part("see", "It comes up full"),
  ],
};
const wells: Plan = { ...plan, on: well.key, sections: [{ name: "", about: "", steps: [well] }] };

test("each command is under its words in the notebook, and beside them in the small box", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const box = async (name: string) => (await page.locator(name).filter({ hasText: /moon full/i }).last().boundingBox())!;
  await page.setViewportSize({ width: 760, height: 480 });
  await openPlan(page, wells);
  await expect(page.locator(".step-parts > li")).toHaveCount(4);
  expect(await cutOff(page)).toEqual([]);
  const [words, command] = [await box(".do p"), await box(".do .command")];
  expect(command.x).toBe(words.x);
  expect(command.y).toBeGreaterThanOrEqual(words.y + words.height);

  await page.setViewportSize({ width: 520, height: 212 });
  await openPage(page, { label: "note", noteBox: { ...NOTE_BOX, plan: wells, project: "Lantern" }, plans: [wells] });
  await expect(page.locator(".part")).toHaveCount(4);
  expect(await cutOff(page)).toEqual([]);
  const [said, key] = [await box(".part p"), await box(".part .command")];
  expect(key.x).toBeGreaterThan(said.x + said.width);
  expect(Math.abs(key.y + key.height / 2 - said.y - said.height / 2)).toBeLessThan(1);
  await page.keyboard.press("2");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("moon full");
});
