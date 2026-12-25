// A plan for the tests, with a step of each kind.
import type { Part, Plan, Step } from "./planApi";
import type { Run, Runs } from "./runApi";

export const step = (key: string, rest: Partial<Step> = {}): Step => ({
  key,
  was: [],
  kind: "step",
  text: key,
  title: "",
  commands: [],
  parts: [],
  note: "",
  turn: 0,
  of: 0,
  again: "",
  asks: "",
  only: null,
  ...rest,
});

export const part = (what: Part["what"], text: string, commands: string[] = []): Part => ({ what, text, menu: [], commands, new: false });
export const menu = (...path: string[]): Part => ({ ...part("menu", ""), menu: path });

/** A step with a question, and one for each answer. */
export const ways = (rest: Partial<Step> = {}) => [
  step("Build it", { asks: "Did it end well?", ...rest }),
  step("Look at the lamps", { only: { step: "Build it", yes: true } }),
  step("Build it by hand", { only: { step: "Build it", yes: false } }),
  step("Light the lamps", { only: { step: "Build it", yes: false } }),
  step("Walk in the rain"),
];

/** How a command of a step went. */
export const run = (step: string, command: string, rest: Partial<Run> = {}): Run => ({
  number: 1,
  step,
  command,
  state: "worked",
  at: "2026-12-24T10:00:00+00:00",
  seconds: 3,
  lines: 1,
  errors: [],
  excerpt: [{ number: 1, text: "Already up to date.", error: false }],
  ...rest,
});

export const runs = (rest: Partial<Runs> = {}): Runs => ({
  folder: "D:\\Projects\\lantern-town",
  problem: "",
  branch: "feature/rain",
  suggested: "",
  runs: [],
  heard: "",
  running: "",
  known: [],
  ...rest,
});

export const plan = (rest: Partial<Plan> = {}): Plan => ({
  project: "Lantern",
  name: "rainy-evenings",
  file: "C:\\Dogear\\Lantern\\plans\\rainy-evenings.md",
  at: "2026-12-24T10:00:00+00:00",
  title: "Rainy evenings",
  branch: "feature/rain",
  version: "0.4.12",
  part: null,
  sections: [
    { name: "Build", about: "", steps: [step("Build it", { commands: ["npm run game"] }), step("Tell Claude", { kind: "stop" })] },
    { name: "Rain", about: "", steps: [step("Walk in the rain"), step("The bench", { note: "bench" })] },
    { name: "Questions", about: "", steps: [step("Is it too dark?", { kind: "ask" })] },
  ],
  on: "Build it",
  answers: {},
  before: {},
  begun: true,
  ended: false,
  unreadable: "",
  ...rest,
});
