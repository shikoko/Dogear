import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Listed, Running } from "./api";
import type { Plan } from "./planApi";
import { PlanPage } from "./PlanPage";
import { plan } from "./testPlan";

const api = vi.hoisted(() => ({ goToStep: vi.fn(), answerStep: vi.fn(), endPlan: vi.fn() }));
vi.mock("./planApi", () => api);
vi.mock("@tauri-apps/api/core", () => ({ convertFileSrc: (path: string) => `asset:${path}` }));

const ABOUT = "It can rain now.\nTry `weather rain` first.";
const SECTIONS = [{ name: "", about: ABOUT, steps: [] }, ...plan().sections];
const BENCH = {
  project: "Lantern",
  id: "bench",
  folder: "C:\\Dogear\\Lantern\\bench",
  unreadable: "",
  note: { text: "The bench", status: "check", fix: "Moved it", app: "", window: "", at: "2026-12-24T10:00:00+00:00", picture: "picture.png", fixPicture: "fix.png", clip: "", frames: [], clipSeconds: 0, problem: "" },
} as unknown as Listed;

let now: Plan;
let show = () => {};

function open(rest: Partial<Plan> = {}, notes: Listed[] = [], running: Running[] = []) {
  now = plan({ sections: SECTIONS, begun: false, ...rest });
  const change = async (asked: Promise<void>) => {
    await asked;
    show();
    return true;
  };
  const page = () => <PlanPage plan={now} others={[]} notes={notes} running={running} change={change} onNext={vi.fn()} onPlan={vi.fn()} onNote={vi.fn()} />;
  const { rerender } = render(page());
  show = () => rerender(page());
  return userEvent.setup();
}
const title = () => screen.getByRole("heading", { level: 1 }).textContent;
const reaches = (words: string) => waitFor(() => expect(title()).toBe(words));
const tile = (name: string) => screen.queryByRole("heading", { name })?.parentElement;
const count = (name: string) => tile(name)?.querySelector(".number")?.getAttribute("aria-label");

beforeEach(() => {
  for (const command of Object.values(api)) command.mockReset().mockResolvedValue(undefined);
  // As the app does it.
  api.goToStep.mockImplementation(async (_: Plan, on: string) => void (now = { ...now, on: on || "Build it", begun: now.begun || !!on }));
  api.endPlan.mockImplementation(async (_: Plan, ended: boolean) => void (now = { ...now, ended, on: "" }));
  Element.prototype.scrollIntoView = vi.fn(async () => {});
});
afterEach(cleanup);

it("says what a plan is about and what's in it, and starts with Enter", async () => {
  const user = open({}, [BENCH]);
  expect(title()).toBe("Rainy evenings");
  expect(document.querySelector(".over p")?.textContent).toBe(ABOUT.replaceAll("`", ""));
  expect(screen.getByLabelText("5")).toBeTruthy();
  expect([...(tile("In this plan")?.querySelectorAll("li") ?? [])].map((it) => it.textContent)).toEqual(["Build 2", "Rain 2", "Questions 1"]);
  expect([count("Your notes"), count("Question"), count("Stop")]).toEqual(["1", "1", "1"]);
  // As it is now that it's fixed.
  expect(document.querySelector(".big-picture > img")?.getAttribute("src")).toContain("fix.png");
  await user.keyboard("{Enter}");
  await reaches("Build it");
  expect(api.goToStep).toHaveBeenCalledWith(expect.anything(), "Build it");
});

it("has lights behind it if there's no picture, and leaves out what isn't in the plan", () => {
  open({ sections: [{ name: "", about: "", steps: plan().sections[1]!.steps }], on: "Walk in the rain" });
  expect(document.querySelector(".shows-plan")).toBeTruthy();
  expect(document.querySelector(".over p")).toBeNull();
  expect(tile("In this plan")?.querySelector("li")?.textContent).toBe("Steps 2");
  expect([tile("Your notes"), tile("Question"), tile("Stop"), tile("Test again")]).toEqual([null, null, null, null].map(() => undefined));
});

it("only counts what's left, after a new version", () => {
  open({ version: "0.4.13", answers: { "Tell Claude": { verdict: "done", told: true } }, before: { "Build it": { verdict: "wrong" } } }, [], [
    { project: "Lantern", version: "0.4.12" },
  ]);
  expect(screen.getByLabelText("4")).toBeTruthy();
  expect(count("Test again")).toBe("1");
  expect(tile("Stop")).toBeUndefined();
  expect(screen.getByText("This plan is for 0.4.13, and you're running 0.4.12.")).toBeTruthy();
});

it("isn't in the way once you've begun, and is before the first step", async () => {
  const user = open({ begun: true });
  expect(title()).toBe("Build it");
  await user.keyboard("{ArrowLeft}");
  expect(title()).toBe("Rainy evenings");
  await user.keyboard("{ArrowRight}");
  await reaches("Build it");
});

it("gives way when you begin in the small box", async () => {
  open();
  now = { ...now, on: "Tell Claude", begun: true };
  show();
  await reaches("Tell Claude");
});

it("doesn't take you away from a step when a new version comes", async () => {
  open({ begun: true, on: "The bench" });
  now = { ...now, version: "0.4.13", begun: false };
  show();
  await reaches("The bench");
});

it("shows a new version to test if you were at the end", async () => {
  const answers = Object.fromEntries(plan().sections.flatMap((it) => it.steps).map((it) => [it.key, { verdict: "done" as const, told: true }]));
  open({ begun: true, on: "", answers });
  expect(title()).toBe("That's the whole plan");
  now = { ...now, version: "0.4.13", begun: false, on: "Build it", answers: {}, before: answers };
  show();
  await reaches("Rainy evenings");
  expect(count("Test again")).toBe("5");
});

it("can end a plan before it starts", async () => {
  const user = open();
  await user.click(screen.getByRole("button", { name: "End plan" }));
  await reaches("You ended this plan");
  expect(screen.getByText("You didn't test anything in it.")).toBeTruthy();
});
