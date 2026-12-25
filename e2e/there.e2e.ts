import { expect, type Page, test } from "@playwright/test";
import { NOTES, NOTE_BOX, OVERVIEW, PLAN, step } from "./made-up";
import { cutOff, openPage, sent } from "./stand-in";

const notebook = { label: "notebook" as const, overview: OVERVIEW, notes: NOTES };
const asked = async (page: Page) => (await sent(page)).filter(([command]) => command === "take_me_there").map(([, note]) => note);

/** Which buttons in the row are on top of another one, or stick out of it. */
const crowded = (page: Page) =>
  page.locator(".actions").evaluate((row) => {
    const boxes = [...row.querySelectorAll("button")].map((it) => it.getBoundingClientRect()).filter((it) => it.width > 0);
    const { right } = row.getBoundingClientRect();
    const over = (one: DOMRect, other: DOMRect) => one.left < other.right - 1 && other.left < one.right - 1 && one.top < other.bottom - 1 && other.top < one.bottom - 1;
    return boxes.filter((it, at) => it.right > right + 1 || boxes.slice(at + 1).some((other) => over(it, other))).length;
  });

/** The widths of the window at which the row doesn't have room for its buttons. */
async function tooNarrow(page: Page) {
  const found: number[] = [];
  for (let width = 760; width <= 1500; width += 20) {
    await page.setViewportSize({ width, height: 700 });
    if ((await crowded(page)) > 0) found.push(width);
  }
  return found;
}

test("the way back to a note's spot has room beside the answers", async ({ page }) => {
  await openPage(page, notebook);
  await page.getByRole("button", { name: /^Check this/ }).click();
  const there = page.getByRole("button", { name: "Take me there" });
  await there.click();
  await page.keyboard.press("t");
  await expect.poll(() => asked(page)).toEqual([3, 3].map((id) => ({ project: "The Garden of Forgotten Things", id: `${id}` })));
  expect(await tooNarrow(page)).toEqual([]);
  // What you answered last is in the same row. The other note doesn't say where it was made.
  await page.keyboard.press("f");
  await expect(there).toBeHidden();
  await page.keyboard.press("ArrowLeft");
  await expect(there).toBeVisible();
  expect(await tooNarrow(page)).toEqual([]);
  // At the end of the round there's one button more.
  for (const key of ["ArrowRight", "f", "ArrowLeft", "ArrowLeft"]) await page.keyboard.press(key);
  await expect(page.getByRole("button", { name: "See all 2" })).toBeVisible();
  await expect(there).toBeVisible();
  expect(await tooNarrow(page)).toEqual([]);
});

test("the way back is in an open note too", async ({ page }) => {
  await openPage(page, notebook);
  await page.getByRole("navigation").getByRole("button", { name: /^All \d/ }).click();
  for (const [note, button] of [[/The bench blocks the door/, "Copy the way there"], [/Too dark by the well/, "Take me there"]] as const) {
    await page.getByRole("button", { name: note }).click();
    await expect(page.getByRole("button", { name: button })).toBeVisible();
    expect(await tooNarrow(page)).toEqual([]);
  }
});

test("the way back has room in a test plan", async ({ page }) => {
  const fix = { status: "check" as const, fix: "Added a lamp by the well." };
  const notes = NOTES.map((it) => (it.id === "1" ? { ...it, note: { ...it.note, ...fix } } : it));
  await openPage(page, { ...notebook, notes, plans: [{ ...PLAN, on: "too dark by the well, before" }] });
  await page.getByRole("navigation").getByRole("button", { name: /^Rainy evenings/ }).click();
  const there = page.getByRole("button", { name: "Copy the way there" });
  await expect(there).toBeVisible();
  expect(await tooNarrow(page)).toEqual([]);
  await page.keyboard.press("Enter");
  await page.locator(".list").getByRole("button", { name: /Too dark by the well/ }).first().click();
  await expect(page.getByRole("button", { name: "Undo" })).toBeVisible();
  await expect(there).toBeVisible();
  expect(await tooNarrow(page)).toEqual([]);
});

const WELL = "go -134234.5 -185501.25 11661 94 -12";
/** One of each kind, with a command that takes you there. */
const STEPS = {
  "that asks": step("Draw water from the well", { commands: [WELL], asks: "Did the bucket come up full?" }),
  "to do": step("Draw water", { commands: ["moon full", WELL] }),
  "to stop at": step("Tell me it's done", { kind: "stop", commands: [WELL] }),
  "with a question": step("Is it too dark?", { kind: "ask", commands: [WELL] }),
};
const AT_THE_WELL = { ...PLAN, sections: [{ name: "The well", about: "", steps: Object.values(STEPS) }], before: {} };
const lantern = { project: "Lantern", version: "0.4.11", takesYouThere: true };

test("a step's own command has the way there too, with room for it", async ({ page }) => {
  const overview = { ...OVERVIEW, running: [lantern] };
  await openPage(page, { ...notebook, overview, plans: [{ ...AT_THE_WELL, on: STEPS["that asks"].key }] });
  await page.getByRole("navigation").getByRole("button", { name: /^Rainy evenings/ }).click();
  const there = page.getByRole("button", { name: "Take me there" });
  const words = page.getByRole("heading", { level: 1 });
  for (const { text } of Object.values(STEPS)) {
    await expect(words).toHaveText(text);
    await expect(there).toBeVisible();
    expect(await tooNarrow(page), text).toEqual([]);
    await page.keyboard.press("ArrowRight");
  }
  await page.locator(".list").getByRole("button", { name: /Draw water from the well/ }).first().click();
  await expect(words).toHaveText(STEPS["that asks"].text);
  await page.keyboard.press("t");
  await expect.poll(async () => (await sent(page)).filter(([command]) => command === "take_me_to")).toEqual([["take_me_to", { project: "Lantern", command: WELL }]]);
  // With an answer there's Undo too.
  for (const [key, { text }] of [["y", STEPS["that asks"]], ["Enter", STEPS["to do"]], ["g", STEPS["to stop at"]]] as const) {
    await expect(words).toHaveText(text);
    await page.keyboard.press(key);
    await expect(words).not.toHaveText(text);
    // In a question, the arrows are for what you're typing.
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect(page.getByRole("button", { name: "Undo" })).toBeVisible();
    expect(await tooNarrow(page), text).toEqual([]);
    await page.keyboard.press("ArrowRight");
  }
});

test("the way there says so in a window of the usual size", async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 740 });
  const checks = NOTES.map((it) => (it.id === "1" ? { ...it, note: { ...it.note, status: "check" as const, fix: "Added a lamp." } } : it));
  for (const [takesYouThere, words] of [[true, "Go there"], [false, "Copy spot"]] as const) {
    const overview = { ...OVERVIEW, running: [{ ...lantern, takesYouThere }] };
    await openPage(page, { ...notebook, overview, notes: checks, plans: [{ ...PLAN, on: "too dark by the well, before" }] });
    await page.getByRole("navigation").getByRole("button", { name: /^Rainy evenings/ }).click();
    await expect(page.locator(".there .short")).toHaveText(words);
    await expect(page.locator(".there .short")).toBeVisible();
    expect(await crowded(page)).toBe(0);
  }
});

/** How many lines the small box has its keys on. */
const lines = (page: Page) =>
  page.locator("footer button").evaluateAll((all) => new Set(all.map((it) => Math.round(it.getBoundingClientRect().bottom / 8))).size);

for (const [kind, { key }] of Object.entries(STEPS)) {
  test(`the small box has all its keys on one line at a step ${kind}`, async ({ page }) => {
    await page.setViewportSize({ width: 440, height: 212 });
    const plan = { ...AT_THE_WELL, on: key };
    await openPage(page, { label: "note", noteBox: { ...NOTE_BOX, plan, running: [lantern] }, plans: [plan] });
    await expect(page.getByRole("button", { name: "Go there" })).toBeVisible();
    expect(await lines(page)).toBe(1);
    expect(await cutOff(page)).toEqual([]);
  });
}

for (const takesYouThere of [true, false]) {
  test(`the small box has all its keys on one line, ${takesYouThere ? "to go there" : "to copy the way"}`, async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.setViewportSize({ width: 440, height: 212 });
    const plan = { ...PLAN, on: "too dark by the well, before" };
    const [first] = NOTES;
    if (!first) throw new Error("There are no made-up notes");
    const checks = { ...first, note: { ...first.note, status: "check" as const, fix: "Added a lamp by the well." } };
    const noteBox = { ...NOTE_BOX, plan, checks, running: [{ ...lantern, takesYouThere }] };
    await openPage(page, { label: "note", noteBox, plans: [plan] });
    await expect(page.getByRole("button", { name: takesYouThere ? "Go there" : "Copy spot" })).toBeVisible();
    expect(await lines(page)).toBe(1);
    expect(await cutOff(page)).toEqual([]);
    await page.keyboard.press("t");
    await expect(page.locator(".what")).toBeHidden();
    expect((await asked(page)).length).toBe(takesYouThere ? 1 : 0);
    if (!takesYouThere) expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(WELL);
  });
}
