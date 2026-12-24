import { expect, type Page, test } from "@playwright/test";
import type { Listed } from "../src/api";
import type { Plan, Step } from "../src/planApi";
import { NOTES, NOTE_BOX, OVERVIEW, PLAN } from "./made-up";
import { cutOff, openPage } from "./stand-in";

const [plain] = PLAN.sections[0]!.steps as [Step];
const long: Step = {
  ...plain,
  key: "fill the puddles",
  text: "Fill the puddles in the square behind the bakery",
  menu: ["Tools", "Lantern Town", "Weather and Seasons", "Evening Rain in the Square", "Fill the Puddles and Close This Very Long Menu Again"],
  wait: "until the bar is full",
  see: ["a window says how many puddles it filled, and how long it took", "the square opens, and `stat wet` says 1"],
  commands: ["stat wet"],
  again: "",
};
const walk = (turn: number, note: string): Step => ({ ...long, key: `walk ${turn}`, text: "Walk up to the bakery", menu: ["Tools", "Bakery"], commands: [], see: [], wait: "", turn, of: 2, note });
const plan: Plan = { ...PLAN, before: {}, on: long.key, sections: [{ name: "The square", about: "Before the shops open.", steps: [long, walk(1, "1"), walk(2, "2")] }] };
const notes: Listed[] = NOTES.map((it) => ({ ...it, project: PLAN.project, note: { ...it.note, status: "check", fix: "Added a lamp by the well.", fixPicture: "fix.png" } }));

async function openPlan(page: Page) {
  await openPage(page, { label: "notebook", overview: OVERVIEW, notes, plans: [plan] });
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

test("the small box shows the menu, and the rest can be scrolled to", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 212 });
  await openPage(page, { label: "note", noteBox: { ...NOTE_BOX, plan, project: "Lantern" }, plans: [plan] });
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
