import { expect, test } from "@playwright/test";
import { NOTES, NOTE_BOX, OVERVIEW } from "./made-up";
import { cutOff, openPage, sent } from "./stand-in";

const notebook = { label: "notebook" as const, overview: OVERVIEW, notes: NOTES };
const commands = async (page: Parameters<typeof sent>[0]) => (await sent(page)).map(([command]) => command);

test("a note goes to Claude, comes back, and is closed", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await openPage(page, notebook);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Too dark by the well");

  await page.getByRole("button", { name: /The bench blocks the door/ }).click();
  await page.getByRole("button", { name: "Copy for Claude" }).click();
  await expect.poll(() => commands(page)).toContain("given_to_claude");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("The bench blocks the door");

  await page.getByRole("button", { name: /Too dark by the well/ }).click();
  await page.getByRole("button", { name: "Fixed", exact: true }).click();
  await expect.poll(async () => (await sent(page)).find(([command]) => command === "close_note")?.[1]).toMatchObject({ id: "3" });
});

test("a round of checking ends on the answers, and one can be changed", async ({ page }) => {
  await openPage(page, notebook);
  await page.getByRole("button", { name: /^Check this/ }).click();
  await page.keyboard.press("f");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("1 fixed");
  expect(await cutOff(page)).toEqual([]);
  await page.getByRole("list").getByRole("button", { name: /Too dark by the well/ }).click();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => commands(page)).toContain("check_again");
});

test("all new notes are copied at once", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await openPage(page, notebook);
  await page.getByRole("button", { name: /^Copy \d+ new/ }).first().click();
  await expect(page.getByText(/^Copied \d+ note/)).toBeVisible();
});

test("a new version is offered at the top, and why it couldn't be installed is said", async ({ page }) => {
  const update = { ...OVERVIEW.update, stage: "ready" as const, found: "0.2.0" };
  const why = "You're writing a note. Save it or throw it away first.";
  await openPage(page, { ...notebook, overview: { ...OVERVIEW, update }, fails: { restart_to_update: why } });
  await page.getByRole("button", { name: "Restart to update" }).click();
  await expect(page.getByRole("alert")).toHaveText(why);
});

for (const [width, height] of [[760, 480], [1100, 740], [1920, 1080]] as const) {
  test(`nothing is cut off at ${width} x ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const update = { ...OVERVIEW.update, stage: "ready" as const, found: "0.2.0-beta.13" };
    await openPage(page, { ...notebook, overview: { ...OVERVIEW, update } });
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await cutOff(page)).toEqual([]);
    await page.getByRole("button", { name: "Settings" }).click();
    await expect(page.getByRole("heading", { name: "Updates" })).toBeVisible();
    expect(await cutOff(page)).toEqual([]);
  });
}

test("the note box saves what you type", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 212 });
  await openPage(page, { label: "note", noteBox: NOTE_BOX });
  await expect(page.getByRole("textbox")).toBeFocused();
  await page.keyboard.type("The door is stuck");
  expect(await cutOff(page)).toEqual([]);
  await page.keyboard.press("Enter");
  await expect.poll(() => sent(page)).toContainEqual(["save_note", { text: "The door is stuck" }]);
});
