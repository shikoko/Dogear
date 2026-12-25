// Talking to the note box, and the card for it in the settings, in a real browser.
import { expect, test } from "@playwright/test";
import type { Speaking } from "../src/speechApi";
import { NOTE_BOX, OVERVIEW } from "./made-up";
import { cutOff, openPage, sent } from "./stand-in";

const picture = "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='16' height='9'/>";
const box = { ...NOTE_BOX, talk: true, picture, pictureSize: [1600, 900] as [number, number] };

test("what you say is typed where the caret is, and Ctrl+Z takes it back", async ({ page }) => {
  await page.setViewportSize({ width: 520, height: 212 });
  await openPage(page, { label: "note", noteBox: box, said: "The lamp flickers." });
  const field = page.getByRole("textbox");
  await expect(field).toBeFocused();
  expect(await cutOff(page)).toEqual([]);
  await page.keyboard.type("At the well.");
  for (let back = 0; back < "At the well.".length; back++) await page.keyboard.press("ArrowLeft");
  await page.keyboard.down("Tab");
  await expect(page.getByRole("img", { name: "Listening" })).toBeInViewport({ ratio: 1 });
  expect(await cutOff(page)).toEqual([]);
  await page.waitForTimeout(500);
  await page.keyboard.up("Tab");
  await expect(field).toHaveValue("The lamp flickers. At the well.");
  // The caret is after the words, so you can go on.
  await page.keyboard.type("Again.");
  await expect(field).toHaveValue("The lamp flickers. Again.At the well.");
  for (let undo = 0; undo < 9 && (await field.inputValue()) !== "At the well."; undo++) await page.keyboard.press("Control+z");
  await expect(field).toHaveValue("At the well.");
  await page.keyboard.press("Enter");
  await expect.poll(() => sent(page)).toContainEqual(["save_note", { text: "At the well.", marks: [] }]);
});

test("there's room to say why the microphone can't be used", async ({ page }) => {
  await page.setViewportSize({ width: 520, height: 212 });
  const why =
    "Windows doesn't let Dogear use the microphone. Open Windows' settings, then Privacy & security, then Microphone, " +
    "and turn on Let desktop apps access your microphone.";
  const strip = Array<string>(8).fill(picture);
  await openPage(page, { label: "note", noteBox: { ...box, video: true, strip }, fails: { listen_to_me: why } });
  await expect(page.getByRole("textbox")).toBeFocused();
  await page.keyboard.down("Tab");
  await expect(page.getByRole("alert")).toHaveText(why);
  await expect(page.getByRole("button", { name: "Hold Tab to talk" })).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("textbox")).toBeInViewport({ ratio: 1 });
  expect(await cutOff(page)).toEqual([]);
});

for (const [width, height] of [[620, 852], [960, 672]] as const) {
  test(`you can talk while you draw, at ${width} x ${height}`, async ({ page }) => {
    await page.setViewportSize({ width: 520, height: 212 });
    await openPage(page, { label: "note", noteBox: box, said: "This lamp." });
    await page.getByRole("button", { name: "Draw on the picture" }).click();
    await page.setViewportSize({ width, height });
    await expect(page.getByRole("button", { name: "Hold Tab to talk" })).toBeInViewport({ ratio: 1 });
    expect(await cutOff(page)).toEqual([]);
    await page.keyboard.down("Tab");
    await expect(page.getByRole("img", { name: "Listening" })).toBeInViewport({ ratio: 1 });
    expect(await cutOff(page)).toEqual([]);
    await page.waitForTimeout(500);
    await page.keyboard.up("Tab");
    await expect(page.getByRole("textbox")).toHaveValue("This lamp.");
  });
}

const OFF: Speaking = { stage: "off", supported: true, percent: 0, size: 472_618_597, microphone: "", problem: "" };
const cards: Record<string, Speaking> = {
  off: { ...OFF, problem: "The download stopped. Check your internet, and try again." },
  downloading: { ...OFF, stage: "downloading", percent: 100 },
  on: { ...OFF, stage: "on", microphone: "Headset Microphone (The Longest Name of a Wireless Headset)" },
};
for (const [stage, speaking] of Object.entries(cards)) {
  test(`the settings have room for talking while it's ${stage}`, async ({ page }) => {
    const spokenNames = ["Biscuit", "Marrowick", "Harrowmere", "The Old Mill by the River"];
    const overview = { ...OVERVIEW, settings: { ...OVERVIEW.settings, spokenNames } };
    await openPage(page, { label: "notebook", overview, notes: [], others: { speaking } });
    await page.getByRole("button", { name: "Settings" }).click();
    await page.getByRole("button", { name: /^Making a note/ }).click();
    for (const [width, height] of [[760, 480], [1100, 740], [1920, 1080]] as const) {
      await page.setViewportSize({ width, height });
      await expect(page.getByText("Talking", { exact: true })).toBeVisible();
      expect(await cutOff(page)).toEqual([]);
    }
  });
}
