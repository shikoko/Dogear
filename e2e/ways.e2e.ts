import { expect, type Page, test } from "@playwright/test";
import type { Plan, Step } from "../src/planApi";
import { part } from "../src/testPlan";
import { NOTES, NOTE_BOX, OVERVIEW, PLAN } from "./made-up";
import { cutOff, openPage, sent } from "./stand-in";

const [plain] = PLAN.sections[0]!.steps as [Step];
const step = (key: string, text: string, rest: Partial<Step> = {}): Step => ({ ...plain, key, text, commands: [], again: "", ...rest });
const only = (asked: string, yes: boolean) => ({ only: { step: asked, yes } });
const steps = [
  step("build", "Build the whole town with one command, and wait for all of it", {
    parts: [part("do", "Start it from the square", ["town all"]), part("see", "it ends with: Lantern Town is ready")],
    asks: "Did it get all the way to the end, with every house, lamp and bakery in the list?",
  }),
  step("lamps", "Check that it lists 12 lamps", { ...only("build", true), asks: "Are they all lit?" }),
  step("dark", "Light the ones that are still dark by hand, one after another, from the well to the bakery", only("lamps", false)),
  step("houses", "Build the houses by hand", only("build", false)),
  step("stop", "Tell me what the first error says", { kind: "stop", ...only("build", false) }),
  step("commit", "Commit the new town", {
    parts: [
      { ...part("commit", "", ["feature/the-whole-town-with-one-command-and-the-lamps"]), new: true },
      part("files", "everything that changed, the deleted files too"),
      part("message", "", ["Build the whole town with one command, and light its lamps"]),
    ],
  }),
];
const plan: Plan = { ...PLAN, before: {}, on: "build", sections: [{ name: "The town", about: "", steps }] };
const title = (page: Page) => page.getByRole("heading", { level: 1 });
const middle = async (page: Page, name: string) => {
  const box = (await page.locator(name).first().boundingBox())!;
  return box.y + box.height / 2;
};

for (const [width, height] of [[760, 480], [1100, 740], [1920, 1080]] as const) {
  test(`the ways after a question fit at ${width} x ${height}, and one folds`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openPage(page, { label: "notebook", overview: OVERVIEW, notes: NOTES, plans: [plan] });
    await page.getByRole("navigation").getByRole("button", { name: /^Rainy evenings/ }).first().click();
    const list = page.locator(".list");
    const wide = async () => {
      expect(await cutOff(page)).toEqual([]);
      for (const part of [list, page.locator(".open .body"), page.locator(".answer .actions")]) {
        expect(await part.evaluate((it) => it.scrollWidth - it.clientWidth)).toBe(0);
      }
    };
    await expect(page.locator(".way")).toHaveCount(3);
    await expect(page.locator(".lights u")).toHaveCount(2);
    await wide();
    await page.keyboard.press("y");
    await expect(title(page)).toHaveText("Check that it lists 12 lamps");
    await expect(list.getByText("2 steps, not needed")).toBeVisible();
    await expect(page.locator(".lights u")).toHaveCount(3);
    await wide();
    await page.keyboard.press("n");
    await expect(title(page)).toContainText("Light the ones that are still dark");
    await wide();
    await page.keyboard.press("Enter");
    await expect(title(page)).toHaveText("Commit the new town");
    await wide();
    expect((await sent(page)).filter(([name]) => name === "answer_step").map(([, args]) => (args as { answer: unknown }).answer)).toEqual([
      { verdict: "done", text: "Yes" },
      { verdict: "done", text: "No" },
      { verdict: "done" },
    ]);
    // Another answer brings the other way back.
    await list.getByRole("button", { name: "Done: Build the whole town" }).click();
    await page.getByRole("button", { name: "No", exact: true }).click();
    await expect(title(page)).toHaveText("Build the houses by hand");
    await expect(list.getByText("2 steps, not needed")).toBeVisible();
  });
}

test("the small box has room for a question and for a commit", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.setViewportSize({ width: 520, height: 212 });
  for (const on of ["build", "commit"]) {
    const shown = { ...plan, on };
    await openPage(page, { label: "note", noteBox: { ...NOTE_BOX, plan: shown, project: "Lantern" }, plans: [shown] });
    await expect(page.locator(".part")).toHaveCount(3);
    expect(await cutOff(page)).toEqual([]);
    expect(await page.locator(".what").evaluate((it) => it.scrollWidth - it.clientWidth)).toBe(0);
    expect(await page.locator(".note footer").evaluate((it) => it.scrollWidth - it.clientWidth)).toBe(0);
  }
  // The picture is beside the middle of its line.
  expect(Math.abs((await middle(page, ".part .part-commit")) - (await middle(page, ".part p")))).toBeLessThan(1);
  await page.keyboard.press("1");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("feature/the-whole-town-with-one-command-and-the-lamps");
});
