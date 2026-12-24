import { describe, expect, it } from "vitest";
import type { Listed, Settings } from "../api";
import { plan, step } from "../testPlan";
import { listedPlans, projectsOf, suggestedName } from "./projects";

const note = (project: string, status = "new", window = "", place?: Record<string, unknown>) =>
  ({ project, note: { status, app: `${project}.exe`, window, place } }) as unknown as Listed;
const settings = (names: Record<string, string> = {}) =>
  ({ apps: [{ exe: "editor.exe", project: "Editor" }], names }) as unknown as Settings;

describe("the projects", () => {
  it("are the ones with an app, a note or a plan, by the names you gave them", () => {
    const notes = [note("Paint", "check"), note("Paint", "fixed"), note("Editor", "check"), note("Paint", "check")];
    expect(projectsOf(settings({ Editor: "Town" }), notes, [plan({ project: "Garden" })])).toEqual([
      { folder: "Garden", name: "Garden", check: 0 },
      { folder: "Paint", name: "Paint", check: 2 },
      { folder: "Editor", name: "Town", check: 1 },
    ]);
  });

  it("are suggested the name their windows say, if they only have a program's", () => {
    const [editor] = projectsOf(settings(), [], []);
    const [named] = projectsOf(settings({ Editor: "My game" }), [], []);
    if (!editor || !named) throw new Error("There's no project");
    const place = { level: "Town" };
    const notes = [
      note("Editor", "new", "Somewhere else", place),
      ...Array.from({ length: 2 }, () => note("Editor", "new", "LanternOfTheTown (64-bit)", place)),
      ...Array.from({ length: 3 }, () => note("Paint", "new", "Untitled", place)),
    ];
    expect(suggestedName(editor, notes)).toBe("Lantern of the Town");
    expect(suggestedName(named, notes)).toBe("My game");
    expect(suggestedName(editor, [note("Editor", "new", "Untitled")])).toBe("Editor");
  });
});

describe("the plans to list", () => {
  const done = { sections: [{ name: "", about: "", steps: [step("Look")] }], answers: { Look: { verdict: "done" as const } } };
  const names = (...args: Parameters<typeof listedPlans>) => listedPlans(...args).map((it) => it.name);

  it("are the newest, others with steps left, and the open one", () => {
    const plans = [plan({ name: "new", ...done }), plan({ name: "old", ...done }), ...["b", "c", "d"].map((name) => plan({ name }))];
    expect(names(plans, null)).toEqual(["new", "b", "c"]);
    expect(names(plans, "Lantern/old")).toEqual(["new", "old", "b", "c"]);
    expect(names([], null)).toEqual([]);
  });

  it("have each project's newest, however many there are", () => {
    const plans = ["a", "b", "c", "d"].flatMap((project) => [plan({ project, name: `${project}1` }), plan({ project, name: `${project}2` })]);
    expect(names(plans, null)).toEqual(["a1", "b1", "c1", "d1"]);
  });
});
