import { expect, it } from "vitest";
import type { Listed, Running } from "../api";
import { part, step } from "../testPlan";
import { tells, wayAt, wayThere, wayTo } from "./there";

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

it("takes you to the note a step checks, unless the step says itself where to go", () => {
  const look = step("Look", { parts: [part("do", "make it day", ["day"])] });
  expect(wayAt(look, made(spot), [app(true)])).toEqual({ ...back, goes: true, command: "go 1 2 3" });
  expect(wayAt(look, made(spot), [])?.goes).toBe(false);
  for (const checks of [undefined, null, made({})]) expect(wayAt(look, checks, [app(true)])).toBeNull();
  expect(wayAt(step("Look", { parts: [part("there", "", ["go 4 5 6"])] }), made(spot), [app(true)])).toBeNull();
});

const to = (command: string, apps: Running[], checks?: Listed) => wayTo("Lantern", command, checks, apps);
const runs = (runsCommands: string[], project = "Lantern"): Running => ({ project, version: "", runsCommands });

it("takes you to a place by its numbers, and to one with a name if the app runs that command", () => {
  const place = { project: "Lantern", note: "" };
  expect(to("go 4 -5.5 .6", [app(true)])).toEqual({ ...place, goes: true, command: "go 4 -5.5 .6" });
  expect(to("go baker", [app(true), runs(["go"])])).toEqual({ ...place, goes: true, command: "go baker" });
  // An app that only runs commands can go to numbers with one.
  expect(to("go 4 5 6", [runs(["go"])]).goes).toBe(true);
  expect(to("teleport 4 5", [app(true)]).goes).toBe(true);
  for (const apps of [[], [app(true)], [app(false), runs(["day"])], [runs(["go"], "Garden")]]) expect(to("go baker", apps).goes).toBe(false);
  for (const apps of [[], [app(false)], [app(true, "Garden")]]) expect(to("go 4 5 6", apps).goes).toBe(false);
  for (const command of ["go inf", "go 1e5", "go 4 5\nquit", "go 4\u202e5"]) expect(to(command, [app(true)]).goes, command).toBe(false);
});

it("goes back to the step's note if that's the same place, as the app said more about it", () => {
  expect(to("go 1 2 3", [app(true)], made(spot))).toEqual({ ...back, goes: true, command: "go 1 2 3" });
  expect(to("go 1 2 4", [app(true)], made(spot)).note).toBe("");
  expect(to("go 1 2 3", [], made(spot)).note).toBe("");
});

it("never says where a command goes", () => {
  for (const apps of [[], [app(true)]]) expect(tells(to("go 4 5 6", apps))).not.toMatch(/\d/);
});
