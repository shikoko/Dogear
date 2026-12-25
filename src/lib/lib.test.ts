import { describe, expect, it } from "vitest";
import { inWords, suggestedProject } from "./names";
import type { Listed } from "../api";
import { ago, keptUntil, secondsFrom, when } from "./notes";
import { shortcutFrom } from "./shortcut";

const press = (code: string, held: string[] = []) =>
  shortcutFrom({
    code,
    ctrlKey: held.includes("ctrl"),
    altKey: held.includes("alt"),
    shiftKey: held.includes("shift"),
    metaKey: held.includes("meta"),
  });

describe("reading a shortcut", () => {
  it("writes the keys the way the app reads them", () => {
    expect(press("F9", ["ctrl"])).toBe("Ctrl+F9");
    expect(press("KeyA", ["shift", "ctrl"])).toBe("Ctrl+Shift+A");
    expect(press("Digit1", ["alt"])).toBe("Alt+1");
    expect(press("KeyQ", ["alt"])).toBe("Alt+Q");
    expect(press("F8")).toBe("F8");
  });

  it("waits while only Ctrl, Alt or Shift is down", () => {
    expect(press("ControlLeft", ["ctrl"])).toBeNull();
  });

  it("refuses keys you type with", () => {
    expect(press("KeyA")).toBeNull();
    expect(press("KeyA", ["shift"])).toBeNull();
    expect(press("Enter", ["ctrl"])).toBeNull();
  });
});

it("suggests a project from the program's name", () => {
  expect(suggestedProject("feast-of_the forgotten.exe")).toBe("Feast of the forgotten");
});

it("suggests the project that's there for another program of the same app", () => {
  const known = ["Paint", "Lantern Town"];
  for (const exe of ["lanterntown.exe", "LanternTown-Win64-Shipping.exe", "lantern_town.exe"]) {
    expect(suggestedProject(exe, known)).toBe("Lantern Town");
  }
  expect([suggestedProject("paintbox.exe", known), suggestedProject("???.exe", ["!"])]).toEqual(["Paintbox", "???"]);
});

it("writes a program's name as a person would", () => {
  expect(["LanternTown", "HouseOfTheLantern", "Town_2", "Lantern Of Town", "lantern", ""].map(inWords)).toEqual([
    "Lantern Town",
    "House of the Lantern",
    "Town 2",
    "Lantern Of Town",
    "lantern",
    "",
  ]);
});

it("reads when a frame was, from the shortcut", () => {
  expect(secondsFrom("frames/03-7.1s-before.jpg")).toBe(-7.1);
  expect(Object.is(secondsFrom("frames/08-0.0s-before.jpg"), 0)).toBe(true);
  expect(secondsFrom("frames/10-2.0s-after.jpg")).toBe(2);
  expect(secondsFrom("picture.png")).toBeNull();
});

it("says when a note was made", () => {
  const now = new Date(2026, 2, 5, 15, 0);
  expect(when(new Date(2026, 2, 5, 9, 5).toISOString(), now)).toMatch(/9:05/);
  expect(when(new Date(2026, 2, 4, 23, 0).toISOString(), now)).toBe("Yesterday");
  expect(when(new Date(2026, 2, 3, 9, 0).toISOString(), now)).toMatch(/3/);
  expect(when("", now)).toBe("");
});

describe("when something was last used", () => {
  const now = new Date(2026, 11, 24, 18, 0);
  const said = (...at: [number, number, number, number, number]) => ago(new Date(...at).toISOString(), now);

  it("counts the minutes, and then says the time or the day", () => {
    expect(said(2026, 11, 24, 18, 0)).toBe("just now");
    expect(said(2026, 11, 24, 17, 59)).toBe("1 minute ago");
    expect(said(2026, 11, 24, 17, 1)).toBe("59 minutes ago");
    expect(said(2026, 11, 24, 9, 5)).toMatch(/^at 9:05|^at 09:05/);
    expect(said(2026, 11, 23, 9, 5)).toBe("yesterday");
    expect(said(2026, 11, 3, 9, 5)).toMatch(/^on .*3/);
  });
});

it("knows until when a fixed note is kept", () => {
  const now = new Date("2026-12-25T12:00:00");
  const until = (status: string, fixedAt?: string) => keptUntil({ status, fixedAt } as Listed["note"], now);
  const said = (day: string, year?: "numeric") => new Date(day).toLocaleDateString([], { day: "numeric", month: "short", year });
  expect(until("fixed", "2026-12-01T12:00:00")).toBe(said("2026-12-31T12:00:00"));
  expect(until("fixed", "2026-12-25T12:00:00")).toBe(said("2027-01-24T12:00:00", "numeric"));
  expect([until("check", "2026-12-01T12:00:00"), until("fixed"), until("fixed", "soon")]).toEqual(["", "", ""]);
});
