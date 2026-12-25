import { expect, type Page, test } from "@playwright/test";
import type { Listed } from "../src/api";
import { note, OVERVIEW } from "./made-up";
import { cutOff, openPage, sent } from "./stand-in";

/** With the longest words there can be, and enough of them for "more". */
const PARTS = ["Lamps", "The Garden of Forgotten Thing", "Donaudampfschifffahrtskapitäne", ...Array.from({ length: 13 }, (_, at) => `Part ${at + 1}`)];
const NOTES: Listed[] = PARTS.flatMap((part, at) => {
  const place = {
    area: at % 2 ? "The old well behind the bakery" : "Harbour",
    weather: at % 3 ? "rain" : "clear (set by hand)",
    version: at % 2 ? "0.4.11-nightly.20261224" : "0.4.12-nightly.20261225",
    lookingAt: { name: at % 2 ? "Street lamp" : "A bench that blocks the door" },
    holding: at % 2 ? "Umbrella" : "Lantern",
    longestFrameMs: at % 2 ? 1830 : 17,
  };
  const labels = { kind: at % 2 ? "behaviour" : "movement", part, place };
  return [
    note(`${at}a`, "claude", `The first one about ${part}`, "Lantern", labels),
    note(`${at}b`, at % 2 ? "check" : "new", `The second one about ${part}`, "Lantern", at < 2 ? { place } : labels),
  ];
});

async function openNotes(page: Page) {
  await openPage(page, { label: "notebook", overview: OVERVIEW, notes: NOTES });
  await page.getByRole("navigation").getByRole("button", { name: /^All \d/ }).click();
}

for (const [width, height] of [[760, 480], [1100, 740]] as const) {
  test(`notes are filtered, grouped and labelled at ${width} x ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openNotes(page);
    const list = page.locator(".list");
    const press = (name: string | RegExp) => list.getByRole("button", { name, exact: true }).click();
    expect(await cutOff(page)).toEqual([]);

    await press("Filter");
    await press("5 more");
    await press("More from the app");
    await expect(list.getByRole("button", { name: "Umbrella 16" })).toBeVisible();
    expect(await cutOff(page)).toEqual([]);
    await press("Donaudampfschifffahrtskapitäne 2");
    await expect(list.locator(".card")).toHaveCount(2);
    await press("Filter");
    expect(await cutOff(page)).toEqual([]);
    await press("Donaudampfschifffahrtskapitäne");

    await press("By Status");
    expect(await cutOff(page)).toEqual([]);
    await press("Part");
    await expect(list.getByRole("heading", { name: "Donaudampfschifffahrtskapitäne" })).toBeVisible();
    expect(await cutOff(page)).toEqual([]);
    await press("Rename Part 2");
    await page.keyboard.type("Lamps");
    expect(await cutOff(page)).toEqual([]);
    await page.keyboard.press("Enter");
    await expect.poll(() => sent(page)).toContainEqual(["rename_part", { project: "Lantern", from: "Part 2", to: "Lamps" }]);
    await expect(list.getByRole("region", { name: "Lamps" }).locator(".card")).toHaveCount(3);

    await press(/^The second one about Lamps/);
    const open = page.getByRole("main");
    await expect(open.getByText("Claude adds the labels when it looks at your notes.")).toBeVisible();
    await open.getByRole("button", { name: "Do it yourself" }).click();
    expect(await cutOff(page)).toEqual([]);
    // As far up as it goes, over the note's buttons. A small window has no room for all of it.
    if (height > 500) await expect(open.getByRole("button", { name: "Done" })).toBeInViewport({ ratio: 1 });
    await open.getByRole("button", { name: "Sound" }).click();
    await open.getByRole("textbox", { name: "Another part" }).fill("Benches");
    await open.getByRole("button", { name: "Done" }).click();
    await expect(open.locator(".labels")).toHaveText("SoundBenchesChange");
    expect((await sent(page)).filter(([command]) => command === "label_note").at(-1)?.[1]).toMatchObject({ kind: "sound", part: "Benches" });
    expect(await cutOff(page)).toEqual([]);
  });
}
