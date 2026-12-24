import { expect, it } from "vitest";
import type { Listed } from "../api";
import { appName, buildOf, dayAndTime, levelOf, positionOf } from "./details";

type Place = Record<string, unknown>;
const listed = (project: string, app: string, window: string, place?: Place) =>
  ({ project, note: { app, window, place } }) as unknown as Listed;
const at = (place?: Place) => listed("", "", "", place).note;

it("calls a game run from an editor by its own name", () => {
  const place = { level: "Town" };
  const title = "LanternTown (64-bit Development PCD3D_SM6) ";
  expect(appName(listed("Someeditor", "SomeEditor.exe", title, place))).toBe("LanternTown");
  expect(appName(listed("Someeditor", "SomeEditor.exe", "Lantern Town [Debug] (x64)", place))).toBe("Lantern Town");
  expect(appName(listed("Someeditor", "SomeEditor.exe", "(64-bit)", place))).toBe("Someeditor");
});

it("keeps the name you gave, and the name of an app that says nothing", () => {
  expect(appName(listed("My game", "SomeEditor.exe", "LanternTown (64-bit)", { level: "Town" }))).toBe("My game");
  expect(appName(listed("Paintbox", "paintbox.exe", "Untitled (1)"))).toBe("Paintbox");
  expect(appName(listed("Someeditor", "SomeEditor.exe", "LanternTown", { level: "Town" }), "My game")).toBe("My game");
});

it("says the level, the position and the build, from whatever the app said", () => {
  const all = at({ level: " Town ", position: { x: 1204.5, y: -310, z: 92.1 }, commit: "3f9c2b7e1d4a5068" });
  expect([levelOf(all), positionOf(all), buildOf(all)]).toEqual(["Town", "1205 -310 92", "3f9c2b7"]);
  for (const none of [at(), at({ level: 3, position: "here", commit: 7, builtAt: "soon" }), at({ position: null })]) {
    expect([levelOf(none), positionOf(none), buildOf(none)]).toEqual(["", "", ""]);
  }
});

it("says only the version, if the app has one", () => {
  expect(buildOf(at({ version: " 0.4.12-dev ", commit: "3f9c2b7e1d4a5068" }))).toBe("0.4.12-dev");
  expect([buildOf(at({ version: 12 })), buildOf(at({ version: { major: 1 } }))]).toEqual(["12", ""]);
});

it("says the time also for another day", () => {
  const now = new Date(2026, 2, 5, 15, 0);
  expect(dayAndTime(new Date(2026, 2, 5, 9, 5).toISOString(), now)).toMatch(/^\D?9:05/);
  expect(dayAndTime(new Date(2026, 2, 4, 9, 5).toISOString(), now)).toMatch(/^Yesterday, .*9:05/);
  expect(dayAndTime("soon", now)).toBe("");
});
