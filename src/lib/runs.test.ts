import { describe, expect, it } from "vitest";
import { part, plan, run, runs, step } from "../testPlan";
import { countOf, howItWent, isElsewhere, nextToRun, silence, took, toRun, usesCode } from "./runs";
import type { Step } from "../planApi";
import { commandsOf, linesOf, wordsOf } from "./plans";

const build = step("Pull and build", {
  parts: [part("do", "Get the newest code", ["look"]), part("run", "", ["git pull"]), part("run", "", ["npm run build"]), part("see", "it's ready")],
});
const commit = step("Commit it", { parts: [{ ...part("commit", "", ["feature/houses"]), new: true }] });
const [pull, npm] = [run(build.key, "git pull"), run(build.key, "npm run build", { number: 2, state: "failed" })];

describe("a step's commands", () => {
  it("are told from the ones to copy, and go with what they're for", () => {
    expect(toRun(build)).toEqual(["git pull", "npm run build"]);
    expect(commandsOf(build)).toEqual(["look"]);
    expect(linesOf(build).map((line) => line.map((it) => it.what))).toEqual([["do", "run", "run"], ["see"]]);
    expect(wordsOf(step("", { text: "", parts: [part("run", "", ["git pull"])] }), undefined)).toBe("git pull");
  });

  it("matter for where the code is, and so does a commit", () => {
    const uses = (...steps: Step[]) => usesCode(plan({ sections: [{ name: "", about: "", steps }] }));
    expect([usesCode(plan()), uses(build), uses(commit)]).toEqual([false, true, true]);
    // The commands of a step you may not need do too.
    expect(uses(step("a", { asks: "Well?" }), { ...build, only: { step: "a", yes: false } })).toBe(true);
  });

  it("run one after the other, and one that failed runs again", () => {
    expect(nextToRun(runs(), build)).toBe("git pull");
    expect(nextToRun(runs({ runs: [pull] }), build)).toBe("npm run build");
    expect(nextToRun(runs({ runs: [pull, npm] }), build)).toBe("npm run build");
    expect(nextToRun(runs({ runs: [pull, { ...npm, state: "worked" }] }), build)).toBeUndefined();
  });

  it("don't run without a folder, or while another one runs", () => {
    expect(nextToRun(null, build)).toBeUndefined();
    expect(nextToRun(runs({ folder: "" }), build)).toBeUndefined();
    expect(nextToRun(runs({ problem: "It isn't there any more." }), build)).toBeUndefined();
    expect(nextToRun(runs({ running: "npm run other" }), build)).toBeUndefined();
  });
});

it("says when the folder is on another branch", () => {
  expect(isElsewhere(runs({ branch: "main" }), plan())).toBe(true);
  expect(isElsewhere(runs(), plan())).toBe(false);
  // Without git, or for a plan without a branch, there's nothing to compare.
  expect(isElsewhere(runs({ branch: "" }), plan())).toBe(false);
  expect(isElsewhere(runs({ branch: "main" }), plan({ branch: "" }))).toBe(false);
  // It's where the plan says to go.
  const committed = plan({ sections: [{ name: "", about: "", steps: [commit, build] }] });
  expect(["feature/houses", "feature/rain", "main"].map((branch) => isElsewhere(runs({ branch }), committed))).toEqual([false, false, true]);
});

it("says how it went as you would", () => {
  expect([3, 102, 3900].map(took)).toEqual(["3 s", "1 min 42 s", "1 h 5 min"]);
  expect([1, 1284].map(countOf)).toEqual(["1 line", "1,284 lines"]);
  expect(howItWent(run("a", "b", { state: "failed", seconds: 48 }), 0)).toBe("Failed after 48 s");
  expect(howItWent(run("a", "b", { state: "stopped", seconds: 5 }), 0)).toBe("Stopped after 5 s");
  const at = "2026-12-24T10:00:00+00:00";
  expect(howItWent(run("a", "b", { state: "running", at }), Date.parse(at) + 61_000)).toBe("1 min 1 s");
});

it("says when a command has been silent for long", () => {
  const heard = "2026-12-24T10:00:00+00:00";
  const after = (seconds: number) => silence(runs({ heard }), Date.parse(heard) + seconds * 1000);
  expect(after(59)).toBe("");
  expect(after(185)).toMatch(/^It has printed nothing for 3 min\./);
});
