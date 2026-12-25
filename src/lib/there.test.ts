import { expect, it } from "vitest";
import type { Listed, Running } from "../api";
import { part, step } from "../testPlan";
import { wayAt, wayThere } from "./there";

const made = (place?: object) => ({ project: "Lantern", id: "bench", note: { place } }) as Listed;
const back = { project: "Lantern", note: "bench" };
const app = (takesYouThere: boolean, project = "Lantern"): Running => ({ project, version: "", takesYouThere });
const spot = { goThere: " go 1 2 3 ", position: { x: 1, y: 2, z: 3 } };

it("asks an app that can take you there, and copies its command for one that can't", () => {
  expect(wayThere(made(spot), [app(true)])).toEqual({ ...back, goes: true, command: "go 1 2 3" });
  expect(wayThere(made(spot), [app(false)])).toEqual({ ...back, goes: false, command: "go 1 2 3" });
  // An editor and its game, of the same project.
  expect(wayThere(made(spot), [app(false), app(true)])?.goes).toBe(true);
});

it("promises nothing that no running app said it can do", () => {
  expect(wayThere(made(spot), [])?.goes).toBe(false);
  expect(wayThere(made(spot), [app(true, "Garden")])?.goes).toBe(false);
});

it("needs to know where it was", () => {
  const position = { position: { x: 1, y: 2, z: 3 } };
  expect(wayThere(made(position), [app(true)])).toEqual({ ...back, goes: true, command: "" });
  for (const apps of [[], [app(false)]]) expect(wayThere(made(position), apps)).toBeNull();
  for (const place of [undefined, {}, { level: "Town" }, { goThere: 7 }]) expect(wayThere(made(place), [app(true)])).toBeNull();
});

it("never copies more than one line, or what can't be seen", () => {
  for (const goThere of ["go 1\nquit", "go 1\u202e2"]) expect(wayThere(made({ goThere }), [app(false)])).toBeNull();
});

it("takes you to the note a step checks, or else where the step's own command goes", () => {
  const walk = step("Walk", { commands: ["weather rain"], parts: [part("do", "to the well", ["go 4 5 6"]), part("do", "and back", ["go 7 8 9"])] });
  const to = { project: "Lantern", note: "", goes: true, command: "go 4 5 6" };
  expect(wayAt("Lantern", walk, undefined, [app(true)])).toEqual(to);
  expect(wayAt("Lantern", walk, made(spot), [app(true)])).toEqual({ ...back, goes: true, command: "go 1 2 3" });
  // A note from before the app said where you were.
  expect(wayAt("Lantern", walk, made({}), [app(true)])).toEqual(to);
  // Its command has a button that copies it.
  for (const apps of [[], [app(false)], [app(true, "Garden")]]) expect(wayAt("Lantern", walk, undefined, apps)).toBeNull();
  expect(wayAt("Lantern", walk, made(spot), [])?.goes).toBe(false);
});

it("only takes a command for the app that starts with go", () => {
  for (const command of ["go", "gone 1 2", "weather rain", "teleport 1 2 3"]) {
    expect(wayAt("Lantern", step("Walk", { commands: [command] }), undefined, [app(true)])).toBeNull();
  }
  for (const what of ["run", "commit", "message"] as const) {
    expect(wayAt("Lantern", step("Walk", { parts: [part(what, "", ["go test ./..."])] }), undefined, [app(true)])).toBeNull();
  }
});
