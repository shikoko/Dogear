import { expect, type Page, test } from "@playwright/test";
import type { Plan, Step } from "../src/planApi";
import type { Runs } from "../src/runApi";
import { part, run, runs } from "../src/testPlan";
import { NOTE_BOX, NOTES, OVERVIEW, PLAN } from "./made-up";
import { cutOff, openPage, sent } from "./stand-in";

const [plain] = PLAN.sections[0]!.steps as [Step];
const LONG = "npm run build -- --pictures D:\\Projects\\lantern-town\\pictures\\the-square-behind-the-bakery\\at-dusk --all && npm run count";
const step: Step = {
  ...plain,
  key: "Pull and build",
  text: "Pull and build",
  commands: [],
  again: "",
  parts: [
    part("do", "Get the newest code"),
    part("run", "", ["git pull"]),
    part("do", "Build the game"),
    part("run", "", [LONG]),
    part("see", "it ends with: Lantern Town is ready"),
  ],
};
const plan: Plan = { ...PLAN, branch: "feature/rain", before: {}, answers: {}, on: step.key, sections: [{ name: "Build", about: "", steps: [step] }] };
const pull = run(step.key, "git pull");
const line = (number: number, text: string, error = false) => ({ number, text, error });
const wide = `src/weather/puddles.ts(41,17): error TS2554: ${"a/very/long/path/".repeat(8)}`;
const failed = run(step.key, LONG, { number: 2, state: "failed", seconds: 363, lines: 1284, errors: [814, 1100], excerpt: [line(814, wide, true)] });
const now = new Date().toISOString();
const STATES: Record<string, Runs> = {
  "without a folder": runs({ folder: "", branch: "", suggested: "D:\\Projects\\games\\lantern-town\\the-newest-copy-of-it" }),
  "on another branch": runs({ branch: "feature/a-very-long-branch-name-for-the-evening-rain" }),
  "while one runs": runs({ running: LONG, heard: now, runs: [pull, { ...failed, state: "running", at: now, excerpt: [line(0, wide)] }] }),
  "after one failed": runs({ runs: [pull, failed] }),
};
const printed = Array.from({ length: 1284 }, (_, index) => (index === 813 ? wide : `Packed pictures/town/${index + 1}.png`));

async function openPlan(page: Page, state: Runs, [width, height]: readonly [number, number] = [1100, 740]) {
  await page.setViewportSize({ width, height });
  await openPage(page, { label: "notebook", overview: OVERVIEW, notes: NOTES, plans: [plan], runs: state, printed });
  await page.getByRole("navigation").getByRole("button", { name: /^Rainy evenings/ }).first().click();
  await expect(page.getByText("Build the game")).toBeAttached();
}
const ran = async (page: Page) => (await sent(page)).filter(([command]) => command === "run_command").map(([, args]) => (args as { command: string }).command);

for (const [name, state] of Object.entries(STATES)) {
  test(`a step's commands fit ${name}`, async ({ page }) => {
    for (const size of [[760, 480], [1100, 740], [1920, 1080]] as const) {
      await openPlan(page, state, size);
      expect(await page.locator(".plan .open .body").evaluate((it) => it.scrollWidth - it.clientWidth)).toBe(0);
      expect(await cutOff(page)).toEqual([]);
    }
  });

  test(`a step's commands fit in the small box ${name}`, async ({ page }) => {
    await page.setViewportSize({ width: 440, height: 212 });
    await openPage(page, { label: "note", noteBox: { ...NOTE_BOX, plan, project: "Lantern" }, plans: [plan], runs: state });
    await expect(page.locator(".what")).toContainText("Build the game");
    expect(await page.locator(".what").evaluate((it) => it.scrollWidth - it.clientWidth)).toBe(0);
    await expect(page.locator("footer")).toBeInViewport({ ratio: 1 });
  });
}

test("a command only runs when all of it is on the screen", async ({ page }) => {
  await openPlan(page, runs({ runs: [pull] }), [760, 480]);
  const next = page.locator("[data-next-to-run]");
  await page.locator(".plan .open .body").evaluate((it) => it.scrollTo(0, 0));
  await expect(next).not.toBeInViewport({ ratio: 1 });
  await page.keyboard.press("r");
  await expect(next).toBeInViewport({ ratio: 1 });
  expect(await ran(page)).toEqual([]);
  await page.keyboard.press("r");
  await expect(page.getByRole("button", { name: "Stop" })).toBeVisible();
  expect(await ran(page)).toEqual([LONG]);
  await page.getByRole("button", { name: "Stop" }).click();
  await expect(page.getByText(/^Stopped after/)).toBeVisible();
});

test("the folder is asked for once, with the app's own buttons", async ({ page }) => {
  await openPlan(page, runs({ folder: "", suggested: "D:\\Projects\\lantern-town" }));
  for (const name of ["Use this folder", "Choose another"]) await expect(page.getByRole("button", { name })).toHaveClass(/pixel/);
  await page.getByRole("button", { name: "Use this folder" }).click();
  await expect(page.getByRole("button", { name: "Run git pull" })).toHaveClass(/pixel/);
  await expect(page.getByRole("button", { name: "Use this folder" })).toHaveCount(0);
});

for (const size of [[760, 480], [1100, 740]] as const) test(`all it printed opens at the first error at ${size.join(" x ")}`, async ({ page }) => {
  await openPlan(page, runs({ runs: [pull, failed] }), size);
  await page.getByRole("button", { name: "Show all" }).click();
  await expect(page.locator(".printed .on")).toBeInViewport();
  await expect(page.locator(".printed .on")).toContainText("814");
  await expect(page.getByText("1,284 lines, error 1 of 2")).toBeVisible();
  expect(await cutOff(page)).toEqual([]);
});

test("the line over the app gives a long command's place to how it went", async ({ page }) => {
  await page.setViewportSize({ width: 720, height: 96 });
  await openPage(page, { label: "strip", others: { told_run: { command: LONG, state: "failed", seconds: 48, shortcut: "Alt+A" } } });
  await expect(page.getByText("failed after 48 s")).toBeInViewport({ ratio: 1 });
  await expect(page.getByText("Alt+A")).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe("rgba(0, 0, 0, 0)");
  expect(await cutOff(page)).toEqual([]);
});
