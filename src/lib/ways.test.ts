import { expect, it, vi } from "vitest";
import type { Answer, Step } from "../planApi";
import { plan, step, ways } from "../testPlan";
import { left, placeOf, stepsOf } from "./plans";
import { countOf, isNeeded, sayingYes, saidYes, treeOf, type Twig } from "./ways";

vi.mock("../planApi", () => ({}));

const planOf = (steps: Step[], answers: Record<string, Answer> = {}) => plan({ sections: [{ name: "", about: "", steps }], answers });
const keys = (steps: Step[]) => steps.map((it) => it.key);

/** "ask (yes: a, b) (no: c)" */
const drawn = (twigs: Twig[]): string =>
  twigs.map(({ step, ways }) => [step.key, ...ways.map((way) => `(${way.asks}${way.yes ? "yes" : "no"}: ${drawn(way.twigs)})`)].join(" ")).join(", ");

it("counts the steps for your answer, and not the others", () => {
  const open = planOf(ways());
  expect(keys(stepsOf(open))).toEqual(["Build it", "Walk in the rain"]);
  expect(ways().map((one) => isNeeded(open, one))).toEqual([true, undefined, undefined, undefined, true]);
  const yes = planOf(ways(), { "Build it": sayingYes(true) });
  expect(keys(stepsOf(yes))).toEqual(["Build it", "Look at the lamps", "Walk in the rain"]);
  const no = planOf(ways(), { "Build it": sayingYes(false), "Look at the lamps": { verdict: "done" } });
  expect(keys(stepsOf(no))).toEqual(["Build it", "Build it by hand", "Light the lamps", "Walk in the rain"]);
  expect([left(no), placeOf(no, ways()[3]!)]).toEqual([3, "Step 3 of 4"]);
  // Something was wrong instead, so nobody knows which way it goes.
  const wrong = planOf(ways(), { "Build it": { verdict: "wrong", text: "No" } });
  expect(ways().map((one) => isNeeded(wrong, one))).toEqual([true, undefined, undefined, undefined, true]);
});

it("reads a Yes and a No, however they're written", () => {
  const said = (text?: string) => saidYes({ verdict: "done", text });
  expect([said("Yes"), said(" no "), said("Nope"), said()]).toEqual([true, false, undefined, undefined]);
  expect(saidYes(undefined)).toBeUndefined();
});

it("puts the steps for each answer under the one that asks", () => {
  expect(drawn(treeOf(ways()))).toBe("Build it (yes: Look at the lamps) (no: Build it by hand, Light the lamps), Walk in the rain");
  const only = (key: string, asked: string, yes: boolean, asks = "") => step(key, { asks, only: { step: asked, yes } });
  const a = step("a", { asks: "Well?" });
  const deep = treeOf([a, only("b", "a", false), only("c", "a", true, "Dark?"), only("d", "c", true), only("e", "c", false)]);
  expect(drawn(deep)).toBe("a (no: b) (yes: c (yes: d) (no: e))");
  expect(deep[0]!.ways.map(countOf)).toEqual([1, 3]);
  // Past a step for everyone, it says what the question was.
  expect(drawn(treeOf([a, step("b"), only("c", "a", true), only("d", "a", false)]))).toBe("a, b (Well?yes: c) (Well?no: d)");
});

it("doesn't need a step that depends on one you don't need", () => {
  const steps = [step("a", { asks: "Well?" }), step("b", { asks: "Dark?", only: { step: "a", yes: true } }), step("c", { only: { step: "b", yes: true } })];
  const needed = (answers: Record<string, Answer>) => isNeeded(planOf(steps, answers), steps[2]!);
  expect(needed({ a: sayingYes(true), b: sayingYes(true) })).toBe(true);
  expect(needed({ a: sayingYes(false), b: sayingYes(true) })).toBe(false);
  expect(needed({ b: sayingYes(true) })).toBeUndefined();
  // The one that asks is gone.
  expect(isNeeded(planOf([steps[2]!]), steps[2]!)).toBeUndefined();
});
