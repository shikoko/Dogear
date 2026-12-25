import { expect, it } from "vitest";
import type { Running } from "../api";
import { part, step } from "../testPlan";
import { numbersOf } from "./inApp";

const app = (runsCommands: string[], project = "Lantern"): Running => ({ project, version: "", runsCommands });
const runs = (command: string, ...apps: Running[]) => numbersOf("Lantern", step("Walk", { commands: [command] }), apps)[0]?.runs;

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
  expect(numbersOf("Lantern", walk, [app(["day", "shop"])])).toEqual([
    { text: "weather rain", runs: false },
    { text: "day 14:30", runs: true },
    { text: "day", runs: false },
    { text: "Day and night", runs: false },
    { text: "shop open", runs: true },
  ]);
});
