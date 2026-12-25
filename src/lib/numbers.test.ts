import { expect, it } from "vitest";
import type { Running } from "../api";
import { part, step } from "../testPlan";
import { numbersOf } from "./numbers";

const app = (runsCommands: string[], project = "Lantern"): Running => ({ project, version: "", runsCommands });
const runs = (command: string, ...apps: Running[]) => numbersOf("Lantern", step("Walk", { commands: [command] }), null, apps)[0]?.runs;

it("runs a command in the app that names its first word, and copies any other", () => {
  for (const command of ["day 14:30", "day", " Day  1"]) expect(runs(command, app(["shop", "DAY"])), command).toBe(true);
  for (const command of ["days", "quit", "open day", "", "day 1\nquit", "day 1\u202e2"]) expect(runs(command, app(["day"])), command).toBe(false);
  expect(runs("day", app([]), app(["day"]))).toBe(true);
  for (const apps of [[], [app(["day"], "Garden")], [{ project: "Lantern", version: "" }]]) expect(runs("day", ...apps)).toBe(false);
});

it("numbers everything there is to copy, and never runs a branch or a commit's message", () => {
  const parts = [
    part("do", "make it day", ["day 14:30"]),
    part("run", "", ["day --build"]),
    part("commit", "", ["day"]),
    part("message", "", ["Day and night"]),
    part("do", "open the shop", ["shop open"]),
  ];
  const walk = step("Walk", { commands: ["weather rain"], parts });
  expect(numbersOf("Lantern", walk, null, [app(["day", "shop"])])).toEqual([
    { text: "weather rain", runs: false },
    { text: "day 14:30", runs: true },
    { text: "day", runs: false },
    { text: "Day and night", runs: false },
    { text: "shop open", runs: true },
  ]);
});

it("numbers the places among the commands", () => {
  const parts = [part("do", "go to the harbour"), part("there", "", ["go 1 2 3"]), part("do", "wave", ["wave"]), part("there", "", ["go baker"])];
  const ways = (app: Running) => numbersOf("Lantern", step("Walk", { parts }), null, [app]).map(({ text, runs, way }) => [text, runs, !!way]);
  expect(ways({ ...app(["wave"]), takesYouThere: true })).toEqual([["go 1 2 3", true, true], ["wave", true, false], ["go baker", false, true]]);
  expect(ways(app(["go"]))).toEqual([["go 1 2 3", true, true], ["wave", false, false], ["go baker", true, true]]);
});
