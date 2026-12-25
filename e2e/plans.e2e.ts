import { expect, type Page, test } from "@playwright/test";
import type { Listed } from "../src/api";
import { NOTES, NOTE_BOX, OVERVIEW, PLAN } from "./made-up";
import { cutOff, openPage, sent } from "./stand-in";

const older = { ...PLAN, name: "older", branch: "feature/a-new-garden-behind-the-old-bakery", at: "2026-12-20T10:00:00+00:00" };
const notebook = { label: "notebook" as const, overview: OVERVIEW, notes: NOTES, plans: [PLAN, older] };
const box = { label: "note" as const, noteBox: { ...NOTE_BOX, plan: PLAN, project: "Lantern" }, plans: [PLAN] };
const title = (page: Page) => page.getByRole("heading", { level: 1 });
const last = async (page: Page, name: string) => (await sent(page)).filter(([command]) => command === name).at(-1)?.[1];
const copied = (page: Page) => page.evaluate(() => navigator.clipboard.readText());

async function openPlan(page: Page, answers: Parameters<typeof openPage>[1] = notebook) {
  await openPage(page, answers);
  await page.getByRole("navigation").getByRole("button", { name: /^Rainy evenings/ }).first().click();
}

test("a plan is tested from the first step to the results", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await openPlan(page);
  await expect(page.getByText("What you said last time, in 0.4.11")).toBeVisible();
  await expect(page.getByText("This plan is for 0.4.12, and you're running 0.4.11.")).toBeVisible();
  await page.getByRole("button", { name: "Copy npm run game" }).click();
  expect(await copied(page)).toBe("npm run game");
  await page.keyboard.press("Enter");

  await expect(title(page)).toHaveText("Tell me it's done, so I can read the copy's report");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Copied. Paste it to Claude")).toBeVisible();
  expect(await copied(page)).toBe("How it went");
  await page.keyboard.press("g");

  await expect(title(page)).toContainText("The lamps come on one by one");
  await page.keyboard.press("w");
  await page.keyboard.type("Only two lamps");
  await page.keyboard.press("Enter");
  await expect(title(page)).toHaveText("Too dark by the well, before");
  expect(await last(page, "wrong_at_step")).toMatchObject({ text: "Only two lamps" });
  await page.getByRole("button", { name: "Done", exact: true }).click();

  await expect(page.getByLabel("Your answer")).toBeFocused();
  await page.keyboard.type("It's fine");
  await page.keyboard.press("Enter");
  await expect(title(page)).toHaveText("That's the whole plan");
  await expect(page.locator(".tiles .is-wrong .number")).toHaveAttribute("aria-label", "1");
  // Changing an answer is always possible.
  await page.locator(".lights .is-wrong").click();
  await expect(title(page)).toContainText("The lamps come on one by one");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("button", { name: "Undo" })).toBeHidden();
});

test("a pasted plan shows up", async ({ page }) => {
  await openPage(page, notebook);
  await page.getByRole("button", { name: "Add a plan" }).click();
  await page.getByLabel("The plan", { exact: true }).fill("1. Walk in the rain");
  await page.getByLabel("Project").selectOption("Lantern");
  await page.getByRole("button", { name: "Add the plan" }).click();
  await expect(title(page)).toHaveText("Pull and build. If it fails, stop and copy the error");
  expect(await last(page, "add_plan")).toEqual({ project: "Lantern", text: "1. Walk in the rain" });
});

for (const [width, height] of [[760, 480], [1100, 740], [1920, 1080]] as const) {
  test(`nothing in a plan is cut off or moves at ${width} x ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const fix: Partial<Listed["note"]> = { status: "check", fix: "Added a lamp by the well.", fixPicture: "fix.png" };
    const notes = NOTES.map((it) => (it.id === "1" ? { ...it, note: { ...it.note, ...fix } } : it));
    await openPlan(page, { ...notebook, notes });
    const actions = page.locator(".answer .actions");
    // In the smallest window, two long buttons take two lines.
    const place = async () => {
      const box = await actions.boundingBox();
      return box && (width < 800 ? box.y + box.height : box.y);
    };
    const before = await place();
    for (const name of [/^Test again/, /^Stop/, /^The lamps come on/, /^Too dark by the well/, /^Question/]) {
      await page.locator(".list").getByRole("button", { name }).first().click();
      await expect(page.locator(".step[aria-current=true]")).toHaveAccessibleName(name);
      expect(await cutOff(page)).toEqual([]);
      expect(await actions.evaluate((it) => it.scrollWidth - it.clientWidth)).toBe(0);
      expect(await place()).toBe(before);
    }
    await page.getByRole("button", { name: /^feature\/a-new-garden/ }).click();
    await expect(page.locator(".branch b")).toHaveText(older.branch);
    await page.getByRole("button", { name: "Add a plan" }).click();
    expect(await cutOff(page)).toEqual([]);
  });
}

/** As long as a real one: 94 steps in 14 sections. */
function longPlan(branch: string) {
  const [first] = PLAN.sections[1].steps;
  const sections = Array.from({ length: 14 }, (_, at) => ({
    name: `Part ${at + 1}`,
    about: "",
    steps: Array.from({ length: at < 10 ? 7 : 6 }, (_, nth) => ({ ...first, key: `${at}.${nth}`, text: `Step ${nth + 1} of part ${at + 1}` })),
  }));
  return { ...PLAN, branch, sections, on: "0.0", answers: {}, before: {} };
}

for (const width of [760, 1100]) {
  test(`a plan with 94 steps has room for its branch, and its marks light up at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 740 });
    await openPlan(page, { ...notebook, plans: [longPlan("feature/rainy-evenings")] });
    for (const part of [".branch b", ".branch small"]) {
      expect(await page.locator(part).evaluate((it) => it.scrollWidth - it.clientWidth)).toBe(0);
    }
    const marks = page.locator(".lights u");
    await expect(marks).toHaveCount(94);
    const paint = () => marks.nth(93).evaluate((it) => getComputedStyle(it, "::before").boxShadow);
    expect(await paint()).toBe("none");
    // The last ones, where the card has the least room.
    await marks.nth(93).hover();
    await expect.poll(paint).not.toBe("none");
    await expect(page.locator(".light-card")).toContainText("Step 94 of 94");
    await expect(page.locator(".light-card")).toBeInViewport({ ratio: 1 });
    expect(await cutOff(page)).toEqual([]);
    await marks.nth(93).click();
    await expect(title(page)).toHaveText("Step 6 of part 14");
  });
}

test("the small box goes from step to step, and ties a note to one", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.setViewportSize({ width: 440, height: 212 });
  await openPage(page, box);
  await expect(page.getByText("Step 1 of 5")).toBeVisible();
  for (const words of ["Tell me it's done", "The lamps come on", "Too dark by the well", "Is the rain too heavy"]) {
    expect(await cutOff(page)).toEqual([]);
    await page.keyboard.press("ArrowRight");
    await expect(page.locator(".what")).toContainText(words);
  }
  // The arrows move the caret here, so the ones you can click go back.
  await expect(page.getByLabel("Your answer")).toBeFocused();
  for (let steps = 0; steps < 2; steps++) await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page.locator(".what")).toContainText("The lamps come on");
  await page.keyboard.press("w");
  await expect(page.getByLabel("What's wrong?")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.locator(".what")).toContainText("The lamps come on");
  await page.keyboard.press("1");
  await expect(page.getByRole("button", { name: "Copied weather rain" })).toBeVisible();
  expect(await copied(page)).toBe("weather rain");
});

for (const [width, height] of [[760, 480], [1100, 740]] as const) {
  test(`all five parts of a round are in the sidebar at ${width} x ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const parts = [1, 2, 3, 4, 5].map((number) => ({
      ...structuredClone(PLAN),
      name: `part-${number}`,
      title: `Rainy evenings by the well, part ${number} of 5`,
      part: { number, of: 5 },
    }));
    const answers = Object.fromEntries(older.sections.flatMap((it) => it.steps).map((step) => [step.key, { verdict: "done" as const, told: true }]));
    await openPage(page, { ...notebook, plans: [...parts, { ...older, title: "The bag", on: "", answers }] });
    const sidebar = page.getByRole("navigation");
    const plans = sidebar.getByRole("button", { name: /^\d\. Rainy evenings/ });
    await expect(plans).toHaveText([1, 2, 3, 4, 5].map((number) => new RegExp(`^\\s*${number}\\. Rainy`)));
    // The small box shows the one you open, too.
    await plans.first().click();
    await expect(plans.first()).toHaveAttribute("aria-pressed", "true");
    await expect.poll(() => last(page, "go_to_step")).toMatchObject({ name: "part-1" });
    expect(await cutOff(page)).toEqual([]);

    await expect(sidebar.getByRole("button", { name: /^The bag/ })).toBeHidden();
    await sidebar.getByRole("button", { name: /^Finished/ }).click();
    await sidebar.getByRole("button", { name: /^The bag/ }).click();
    await expect(title(page)).toHaveText("That's the whole plan");
    // The notes are still there, under all of them.
    await sidebar.getByRole("button", { name: /^All \d/ }).click();
    await expect(page.locator(".card").first()).toBeVisible();
  });
}

for (const [width, height] of [[760, 480], [1100, 740]] as const) {
  test(`a part ends with steps left, and leads on to the next at ${width} x ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const parts = [1, 2].map((number) => ({ ...structuredClone(PLAN), name: `part-${number}`, title: `Part ${number}: Rain`, part: { number, of: 2 } }));
    await openPage(page, { ...notebook, plans: parts });
    const sidebar = page.getByRole("navigation");
    await sidebar.getByRole("button", { name: /^Part 1/ }).click();
    await page.getByRole("button", { name: "End plan" }).click();
    expect(await last(page, "end_plan")).toEqual({ project: "Lantern", name: "part-1", end: true });
    await expect(title(page)).toHaveText("You ended this plan");
    await expect(page.getByRole("button", { name: "Go on with it" })).toBeVisible();
    expect(await cutOff(page)).toEqual([]);
    const actions = page.locator(".over .actions");
    expect(await actions.evaluate((it) => it.scrollWidth - it.clientWidth)).toBe(0);

    await page.getByRole("button", { name: "Go to part 2" }).click();
    await expect(sidebar.getByRole("button", { name: /^Part 2/ })).toHaveAttribute("aria-pressed", "true");
    // It's under Finished once you've left it, and can go on from there.
    await expect(sidebar.getByRole("button", { name: /^Part 1/ })).toBeHidden();
    await sidebar.getByRole("button", { name: /^Finished/ }).click();
    await sidebar.getByRole("button", { name: /^Part 1/ }).click();
    await page.getByRole("button", { name: "Go on with it" }).click();
    await expect(page.getByRole("button", { name: "End plan" })).toBeVisible();
    await expect(sidebar.getByRole("button", { name: /^Finished/ })).toBeHidden();
  });
}

/** The words and the buttons at the end of a plan aren't over the tick or the dog, and neither is over the other. */
async function isClear(page: Page) {
  const covered = await page.locator(".big-picture").evaluate((picture) => {
    const boxes = [...picture.querySelectorAll(".sign, .by-tick, h1, p, button")].map((it) => {
      const range = document.createRange();
      range.selectNodeContents(it);
      return { it, box: (it.matches("h1, p") ? range : it).getBoundingClientRect() };
    });
    const drawn = boxes.filter(({ it, box }) => it.matches(".sign, .by-tick") && box.width > 0);
    return drawn.flatMap((one) =>
      boxes
        .filter(({ it, box }) => it !== one.it && box.left < one.box.right && box.right > one.box.left && box.top < one.box.bottom && box.bottom > one.box.top)
        .map(({ it }) => it.textContent || it.className),
    );
  });
  expect(covered).toEqual([]);
}

const ABOUT = "It can rain now, and the lamps come on by themselves. Look at the well too, which has water again.\nThe shops are closed in this build.";

for (const [width, height, dog] of [[760, 480, false], [1100, 480, false], [1100, 740, true], [1600, 760, true], [1920, 1080, true]] as const) {
  test(`a plan starts with what it's about, ends with a tick and goes on at ${width} x ${height}`, async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.setViewportSize({ width, height });
    await page.clock.install();
    const [first, second] = [1, 2].map((number) => ({
      ...structuredClone(PLAN),
      name: `part-${number}`,
      title: `Rainy evenings by the well and the bakery, part ${number} of 2`,
      part: { number, of: 2 },
      begun: false,
      sections: [{ name: "", about: ABOUT, steps: [] }, ...structuredClone(PLAN.sections)],
    }));
    const last = first.sections.at(-1)!.steps[0].key;
    await openPage(page, { ...notebook, plans: [first, second] });
    const sidebar = page.getByRole("navigation");
    const fits = async () => {
      expect(await cutOff(page)).toEqual([]);
      expect(await page.locator(".home").evaluate((it) => it.scrollWidth - it.clientWidth)).toBe(0);
      const [big, words] = await Promise.all([page.locator(".big-picture").boundingBox(), page.locator(".over").boundingBox()]);
      expect(words!.y).toBeGreaterThanOrEqual(big!.y);
      expect(words!.y + words!.height).toBeLessThanOrEqual(big!.y + big!.height);
    };
    await sidebar.getByRole("button", { name: /^1\. Rainy/ }).click();
    await expect(title(page)).toHaveText(first.title);
    await expect(page.locator(".over p").first()).toHaveText(ABOUT);
    await fits();
    await page.keyboard.press("Enter");
    await expect(title(page)).toHaveText("Pull and build. If it fails, stop and copy the error");
    await page.keyboard.press("ArrowLeft");
    await expect(title(page)).toHaveText(first.title);

    // Every step but the last has an answer.
    await page.keyboard.press("Enter");
    for (const key of ["Enter", "g", "Enter", "Enter"]) {
      const before = await title(page).textContent();
      await page.keyboard.press(key);
      await expect(title(page)).not.toHaveText(before!);
    }
    await expect.poll(() => page.locator(".lights .is-now").count()).toBe(1);
    expect(last).toContain("too heavy");
    await page.getByRole("button", { name: "Skip it" }).click();
    await expect(title(page)).toHaveText("That's the whole plan");
    await expect(page.locator(".wall.shows-tick.draws")).toBeVisible();
    // Dogear's dog lies beside the tick if there's room.
    await expect(page.locator(".by-tick")).toBeVisible({ visible: dog });
    await fits();
    await isClear(page);

    await page.clock.runFor(10_000);
    await expect(title(page)).toHaveText("That's the whole plan");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Stay here" })).toBeVisible();
    await fits();
    await isClear(page);
    await page.clock.runFor(6000);
    await expect(title(page)).toHaveText(second.title);
    await expect(sidebar.getByRole("button", { name: /^2\. Rainy/ })).toHaveAttribute("aria-pressed", "true");
  });
}

test("the small box ends with a tick, beside its words", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 212 });
  const answers = Object.fromEntries(PLAN.sections.flatMap((it) => it.steps).slice(0, -1).map((step) => [step.key, { verdict: "done" as const }]));
  const plan = { ...structuredClone(PLAN), answers, before: {}, on: PLAN.sections.at(-1)!.steps[0].key };
  await openPage(page, { ...box, noteBox: { ...NOTE_BOX, plan, project: "Lantern" }, plans: [plan] });
  await page.getByRole("button", { name: "Skip it" }).click();
  await expect(page.locator(".what")).toContainText("That's the whole plan");
  await expect(page.locator(".wall.shows-tick.draws")).toBeVisible();
  expect(await cutOff(page)).toEqual([]);
  const tick = await page.locator(".sign").boundingBox();
  const middle = await page.locator(".middle").boundingBox();
  expect(tick!.y).toBeGreaterThanOrEqual(middle!.y);
  expect(tick!.y + tick!.height).toBeLessThanOrEqual(middle!.y + middle!.height);
});
