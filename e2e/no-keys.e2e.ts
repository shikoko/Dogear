import { expect, type Page, test } from "@playwright/test";
import { part } from "../src/testPlan";
import { NOTE_BOX, PLAN, step } from "./made-up";
import { cutOff, openPage } from "./stand-in";

const WELL = "go -134234.5 -185501.25 11661 94 -12";
const plan = { ...PLAN, sections: [{ name: "", about: "", steps: ["Look down", "Draw water", "Look up"].map((text) => step(text, { parts: [part("do", "", ["moon full"]), part("there", "", [WELL])] })) }], on: "draw water", before: {} };
const running = [{ project: "Lantern", version: "0.4.11", takesYouThere: true }];

test.use({ viewport: { width: 520, height: 212 } });

/** You clicked in the app, or came back. */
const keyboard = (page: Page, ours: boolean) =>
  page.evaluate((ours) => {
    document.hasFocus = () => ours;
    window.dispatchEvent(new Event(ours ? "focus" : "blur"));
  }, ours);

/** Where the keys at the bottom are. */
const spots = (page: Page) =>
  page.locator("footer :is(button, kbd)").evaluateAll((all) => all.map((it) => it.getBoundingClientRect()).map(({ x, width, height }) => [x, width, height].map(Math.round)));
const faint = (page: Page) => page.locator("kbd").evaluateAll((all) => all.map((it) => Number(getComputedStyle(it.closest(".switch") ?? it).opacity) < 1));

test("the small box dims its keys while another window has the keyboard", async ({ page }) => {
  await openPage(page, { label: "note", noteBox: { ...NOTE_BOX, plan, running }, plans: [plan] });
  const says = page.locator(".no-keys");
  await expect(page.getByText("Draw water")).toBeVisible();
  const before = await spots(page);
  expect(await faint(page)).not.toContain(true);
  await keyboard(page, false);
  await expect(says).toHaveText("Ctrl+Alt+Shift+Insert to use the keys");
  // Only the shortcut that helps isn't dimmed.
  expect((await faint(page)).filter((it) => !it)).toHaveLength(1);
  expect((await spots(page)).slice(1)).toEqual(before);
  expect(await cutOff(page)).toEqual([]);
  await keyboard(page, true);
  await expect(says).toBeHidden();
  expect(await faint(page)).not.toContain(true);
});

test("the box you type a note in says so too", async ({ page }) => {
  await openPage(page, { label: "note", noteBox: NOTE_BOX });
  await page.getByRole("textbox").fill("The bucket is stuck");
  await keyboard(page, false);
  await expect(page.locator(".no-keys")).toHaveText("Ctrl+Shift+F12 to use the keys");
  expect(await cutOff(page)).toEqual([]);
  await expect(page.getByRole("textbox")).toHaveValue("The bucket is stuck");
});

test("Go there turns until the app answers, and nothing moves", async ({ page }) => {
  await openPage(page, { label: "note", noteBox: { ...NOTE_BOX, plan, running }, plans: [plan], hangs: ["take_me_to"] });
  const there = page.getByRole("button", { name: "Go there" }).last();
  await expect(there).toBeVisible();
  const before = await spots(page);
  await page.keyboard.press("t");
  await expect(there).toHaveAttribute("aria-busy", "true");
  await expect(there.locator(".turning")).toBeVisible();
  expect(await spots(page)).toEqual(before);
  // It still shows once you're in another window.
  await keyboard(page, false);
  await expect(page.locator(".no-keys")).toBeVisible();
  await expect(there).toHaveCSS("opacity", "1");
});
