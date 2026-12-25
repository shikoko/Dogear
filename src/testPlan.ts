// A plan for the tests, with a step of each kind.
import type { Part, Plan, Step } from "./planApi";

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
  ...rest,
});

export const part = (what: Part["what"], text: string, commands: string[] = []): Part => ({ what, text, menu: [], commands });
export const menu = (...path: string[]): Part => ({ ...part("menu", ""), menu: path });

export const plan = (rest: Partial<Plan> = {}): Plan => ({
  project: "Lantern",
  name: "rainy-evenings",
  file: "C:\\Dogear\\Lantern\\plans\\rainy-evenings.md",
  at: "2026-12-24T10:00:00+00:00",
  title: "Rainy evenings",
  branch: "feature/rain",
  version: "0.4.12",
  sections: [
    { name: "Build", about: "", steps: [step("Build it", { commands: ["npm run game"] }), step("Tell Claude", { kind: "stop" })] },
    { name: "Rain", about: "", steps: [step("Walk in the rain"), step("The bench", { note: "bench" })] },
    { name: "Questions", about: "", steps: [step("Is it too dark?", { kind: "ask" })] },
  ],
  on: "Build it",
  answers: {},
  before: {},
  unreadable: "",
  ...rest,
});
