import { expect, test, type Page } from "@playwright/test";
import type { Info } from "../src-tauri/setup/ui/api";
import { type Answers, cutOff, openPage, sent } from "./stand-in";

const MINE = "C:\\Users\\someone-with-a-long-name\\AppData\\Local\\Dogear";
const INFO: Info = {
  version: "0.2.0",
  justMeFolder: MINE,
  everyoneFolder: "C:\\Program Files\\Dogear",
  canInstallForEveryone: true,
  installed: null,
  update: false,
  uninstall: false,
  notes: null,
  size: 1000,
};
const INSTALLED = { folder: "D:\\My apps\\Dogear", version: "0.1.0", everyone: false };

test.use({ viewport: { width: 720, height: 480 } });

const open = (page: Page, info: Partial<Info> = {}, rest: Partial<Answers> = {}) =>
  openPage(page, { label: "setup", info: { ...INFO, ...info }, ...rest });
const press = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).click();
/** Nothing's cut off, and nothing has gone below the window's edge. */
async function fits(page: Page) {
  expect(await cutOff(page)).toEqual([]);
  expect(await page.evaluate(() => document.querySelector(".setup")?.scrollHeight)).toBeLessThanOrEqual(480);
}

test("installs just for you, and opens Dogear with a shortcut on the desktop", async ({ page }) => {
  await open(page);
  await fits(page);
  await press(page, "Install");
  await expect(page.getByRole("heading")).toHaveText("Dogear is ready");
  await fits(page);
  await press(page, "Open Dogear");
  await expect.poll(() => sent(page)).toContainEqual(["open", { folder: MINE, shortcut: true }]);
  expect(await sent(page)).toContainEqual(["install", { folder: MINE, everyone: false }]);
});

test("installs for everyone, in a folder you choose", async ({ page }) => {
  await open(page, {}, { others: { choose_folder: "E:\\Tools\\Dogear" } });
  await press(page, "Custom install");
  await page.getByRole("radio", { name: /Everyone/ }).check();
  await expect(page.getByText(INFO.everyoneFolder)).toBeVisible();
  await press(page, "Change");
  await fits(page);
  await press(page, "Install");
  await expect.poll(() => sent(page)).toContainEqual(["install", { folder: "E:\\Tools\\Dogear", everyone: true }]);
});

test("says so when a folder needs an administrator", async ({ page }) => {
  await open(page, {}, { others: { check_folder: { ok: false, problem: "admin" } } });
  await press(page, "Custom install");
  await press(page, "Install");
  await expect(page.getByRole("alert")).toContainText("Only an administrator");
  await fits(page);
});

test("waits for you to quit Dogear", async ({ page }) => {
  await open(page, {}, { others: { running: true } });
  await press(page, "Install");
  await expect(page.getByRole("alert")).toContainText("Dogear is open");
  expect((await sent(page)).map(([command]) => command)).not.toContain("install");
});

test("updates the one that's installed, where it is", async ({ page }) => {
  await open(page, { installed: INSTALLED });
  await fits(page);
  await press(page, "Update");
  await expect.poll(() => sent(page)).toContainEqual(["install", { folder: INSTALLED.folder, everyone: false }]);
});

test("starts an update by itself, once, and can be tried again", async ({ page }) => {
  await open(page, { installed: INSTALLED, update: true }, { fails: { update: "The installer stopped." } });
  await expect(page.getByRole("alert")).toHaveText("The installer stopped.");
  await fits(page);
  const updates = async () => (await sent(page)).filter(([command]) => command === "update").length;
  expect(await updates()).toBe(1);
  await press(page, "Try again");
  await expect.poll(updates).toBe(2);
});

test("lights up its name as it installs", async ({ page }) => {
  await open(page, {}, { hangs: ["install"] });
  await press(page, "Install");
  await expect(page.getByRole("heading")).toHaveText("Installing");
  await expect.poll(() => page.locator(".wordmark .lit").count()).toBeGreaterThan(20);
  await expect(page.getByRole("button", { name: "Close" })).toBeDisabled();
  await fits(page);
});

test("uninstalls, and leaves your notes", async ({ page }) => {
  await open(page, { installed: INSTALLED, uninstall: true, notes: "C:\\Users\\you\\Dogear" });
  await expect(page.getByText("Your notes and settings stay where they are.")).toBeVisible();
  await fits(page);
  await press(page, "Uninstall");
  await expect(page.getByRole("heading")).toHaveText("Dogear is uninstalled");
  await fits(page);
  await press(page, "Show in Explorer");
  await expect.poll(async () => (await sent(page)).at(-1)?.[0]).toBe("show_notes");
});
