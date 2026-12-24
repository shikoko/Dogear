import { describe, expect, it } from "vitest";
import type { Listed } from "../api";
import { byBranch, nextAfter } from "./checking";

const note = (id: string, words: Partial<Listed["note"]>, project = "Lantern") =>
  ({ project, id, note: { status: "check", ...words } }) as Listed;
const ids = (notes: Listed[]) => notes.map((it) => it.id).join("");

describe("notes by branch", () => {
  it("keeps a branch together, and puts notes without one last", () => {
    const notes = [note("a", {}), note("b", { fixBranch: "x" }), note("c", { fixBranch: "y" }), note("d", { fixBranch: "x" })];
    expect(byBranch(notes).map((it) => [it.name, ids(it.notes)])).toEqual([["x", "bd"], ["y", "c"], ["", "a"]]);
  });

  it("doesn't mix projects whose branches have the same name", () => {
    expect(byBranch([note("a", { fixBranch: "x" }), note("b", { fixBranch: "x" }, "Garden")])).toHaveLength(2);
  });

  it("lists each step once, in an order that works for every note", () => {
    const steps = (...lists: string[][]) => byBranch(lists.map((fixSteps, at) => note(`${at}`, { fixSteps })))[0]?.steps;
    expect(steps(["Pull", "Restart"], ["pull", "Build", "Restart"])).toEqual(["Pull", "Build", "Restart"]);
    expect(steps(["Restart"], ["Pull", " ", "Restart"])).toEqual(["Pull", "Restart"]);
    expect(steps([], ["Pull"])).toEqual(["Pull"]);
  });

  it("leaves a note where it was once it's back with Claude", () => {
    const back = note("a", { status: "claude", stillWrong: [{ fix: "", text: "", fixBranch: "x", fixSteps: ["Pull"] }] });
    expect(byBranch([back])[0]).toMatchObject({ name: "x", steps: ["Pull"] });
  });
});

it("goes on to the next note, then back to the ones you skipped", () => {
  const [a, b] = [note("a", {}), note("b", {})] as [Listed, Listed];
  expect([nextAfter([a, b], a), nextAfter([a, b], b), nextAfter([a], a)]).toEqual([b, a, undefined]);
});
