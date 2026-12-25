import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Listed } from "../api";
import { part, plan, step } from "../testPlan";
import {
  besides, commandsOf, copyResults, inParts, isAt, keyAt, kindOf, left, linesOf, nameOf, nextPart, onlyWait, placeOf, SAID, saidIn, stepsOf, tally, titleOf, wordsOf,
} from "./plans";

const api = vi.hoisted(() => ({ planResults: vi.fn(), toldResults: vi.fn() }));
vi.mock("../planApi", () => api);
const copyText = vi.hoisted(() => vi.fn());
vi.mock("./clipboard", () => ({ copyText }));

const done = { verdict: "done" } as const;

describe("a plan", () => {
  it("counts what's done, wrong and left", () => {
    const some = plan({ answers: { "Build it": done, "Tell Claude": done, "The bench": { verdict: "wrong" } } });
    expect(tally(some)).toEqual({ done: 2, wrong: 1, skipped: 0, open: 2 });
    expect(left(some)).toBe(2);
    // An answer to a step that's no longer in the plan doesn't count.
    expect(left(plan({ answers: { "An old step": done } }))).toBe(5);
  });

  it("numbers its steps, and its questions apart", () => {
    const it = plan();
    expect(placeOf(it, step("Walk in the rain"))).toBe("Step 3 of 5");
    expect(placeOf(it, step("Is it too dark?", { kind: "ask" }))).toBe("Question 1 of 1");
  });

  it("goes on with the next part of the same round that isn't over, and then with one before it", () => {
    const part = (number: number, rest = {}) => plan({ name: `${number}`, part: { number, of: 3 }, ...rest });
    const [one, two, three, before] = [part(1), part(2, { ended: true }), part(3), part(1)];
    const all = [plan(), one, two, three, before];
    expect(all.map((it) => nextPart(it, all))).toEqual([undefined, three, three, one, undefined]);
  });

  it("is called after its branch, its title or its file", () => {
    expect(nameOf(plan())).toBe("feature/rain");
    expect(nameOf(plan({ branch: "" }))).toBe("Rainy evenings");
    expect(nameOf(plan({ branch: "", title: "" }))).toBe("rainy-evenings");
  });

  it("has steps that belong together, one for each note", () => {
    const some = [1, 2].map((turn) => step(`walk ${turn}`, { text: "Walk", turn, of: 2 }));
    const it = plan({ sections: [{ name: "", about: "", steps: [...some, step("Walk")] }] });
    expect(some.map((one) => besides(it, one).map((other) => other.key))).toEqual([["walk 2"], ["walk 1"]]);
    expect(besides(it, step("Walk"))).toEqual([]);
  });

  it("knows a note from a step that has another key now", () => {
    const lamps = step("lamps", { was: ["the lamps come on"] });
    const at = (key?: string) => isAt(lamps, { note: { step: key } } as Listed);
    expect([at("lamps"), at("the lamps come on"), at("look"), at()]).toEqual([true, true, false, false]);
  });

  it("says where a step stands, and what it's about", () => {
    const again = plan({ before: { "Walk in the rain": { verdict: "wrong" } }, answers: { "Build it": done } });
    expect(stepsOf(again).map((it) => SAID[kindOf(again, it)])).toEqual(["Done", "Stop", "Test again", "", "Question"]);
    expect(wordsOf(step("Open `Levels`"), undefined)).toBe("Open Levels");
    expect(wordsOf(step("", { commands: ["go", "stay"] }), undefined)).toBe("go, stay");
  });

  it("still has the start of what you said in a note that's deleted", () => {
    expect(saidIn("2026-12-24 184210 too-dark-here")).toBe("Too dark here");
    expect(saidIn("2026-12-24 184210 the-bench-is-blocking-the-door 2")).toBe("The bench is blocking the door…");
    expect(["2026-12-24 184210", "bench"].map(saidIn)).toEqual(["2026-12-24 184210", "bench"]);
    const one = step("Walk", { note: "2026-12-24 184210 too-dark-here", turn: 1, of: 2 });
    expect(wordsOf(one, undefined)).toBe("Too dark here");
    expect(wordsOf({ ...one, turn: 1, of: 1 }, undefined)).toBe("Walk");
  });

  it("has a key for each command, in the order they're needed", () => {
    const go = part("do", "Go", ["go", "run"]);
    const look = part("do", "Look", ["look"]);
    const parts = [go, part("see", "a cat"), part("see", "a dog"), look, part("wait", "a minute"), part("see", "both")];
    const walk = step("Walk", { commands: ["start"], parts });
    expect(commandsOf(walk)).toEqual(["start", "go", "run", "look"]);
    expect([go, look].map((it) => keyAt(walk, it))).toEqual([2, 4]);
    expect(linesOf(walk).map((line) => line.map((it) => it.text))).toEqual([["Go"], ["a cat", "a dog"], ["Look"], ["a minute"], ["both"]]);
    expect(onlyWait(walk)?.text).toBe("a minute");
    expect(onlyWait(step("Wait", { parts: [part("wait", "a"), part("wait", "b")] }))).toBeUndefined();
  });

  it("calls a step by its title, if it has one", () => {
    expect([titleOf(step("Walk")), titleOf(step("Run A > B", { title: "Run B" }))]).toEqual(["Walk", "Run B"]);
  });

  it("has commands in the middle of its words", () => {
    expect(inParts("Type `weather rain` twice")).toEqual([
      { words: "Type ", code: false },
      { words: "weather rain", code: true },
      { words: " twice", code: false },
    ]);
    expect(inParts("It's 5` long")).toEqual([{ words: "It's 5` long", code: false }]);
  });
});

describe("copying the results", () => {
  beforeEach(() => {
    api.planResults.mockReset().mockResolvedValue({ text: "How it went", notes: ["7"] });
    api.toldResults.mockReset().mockResolvedValue(undefined);
    copyText.mockReset().mockResolvedValue(undefined);
  });

  it("writes down that Claude has them", async () => {
    await copyResults(plan());
    expect(copyText).toHaveBeenCalledWith("How it went");
    expect(api.toldResults).toHaveBeenCalledWith(plan(), ["7"]);
  });

  it("doesn't write it down if they couldn't be copied", async () => {
    copyText.mockRejectedValue("No clipboard");
    await expect(copyResults(plan())).rejects.toBe("No clipboard");
    expect(api.toldResults).not.toHaveBeenCalled();
  });
});
