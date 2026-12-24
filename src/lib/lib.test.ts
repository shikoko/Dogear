import { describe, expect, it } from "vitest";
import { suggestedProject } from "./names";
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
