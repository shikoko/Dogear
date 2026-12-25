import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { sayingYes } from "./lib/ways";
import type { Plan, Step } from "./planApi";
import { PlanPage } from "./PlanPage";
import { StepBox } from "./StepBox";
import { part, plan, runs, step, ways } from "./testPlan";

const api = vi.hoisted(() => ({ answerStep: vi.fn(), goToStep: vi.fn(), writeOnStep: vi.fn() }));
vi.mock("./planApi", () => api);
vi.mock("./api", () => ({ onChanged: async () => () => {} }));
const runApi = vi.hoisted(() => ({ runsOf: vi.fn(), onRun: async () => () => {} }));
vi.mock("./runApi", () => runApi);
vi.mock("@tauri-apps/api/core", () => ({ convertFileSrc: (path: string) => `asset:${path}` }));
const copyText = vi.hoisted(() => vi.fn());
vi.mock("./lib/clipboard", () => ({ copyText }));

beforeEach(() => {
  for (const command of [...Object.values(api), copyText]) command.mockReset().mockResolvedValue(undefined);
  runApi.runsOf.mockReset().mockResolvedValue(runs());
  Element.prototype.scrollIntoView = vi.fn(async () => {});
});
afterEach(cleanup);

const planOf = (steps: Step[], rest: Partial<Plan> = {}) => plan({ sections: [{ name: "Build", about: "", steps }], on: steps[0]!.key, ...rest });

function open(it: Plan) {
  const change = async (asked: Promise<void>) => (await asked, true);
  render(<PlanPage plan={it} others={[]} notes={[]} running={[]} change={change} onNext={vi.fn()} onPlan={vi.fn()} onNote={vi.fn()} />);
  return userEvent.setup();
}
function openBox(it: Plan) {
  render(
    <StepBox plan={it} checks={null} version="" shortcut="Alt+A" running={[]} draft={undefined} fresh onDraft={vi.fn()} onChanged={async () => {}} onClose={vi.fn()} />,
  );
  return userEvent.setup();
}
const button = (name: string | RegExp) => screen.queryByRole("button", { name });

const commit = step("Commit the houses", {
  parts: [
    { ...part("commit", "", ["feature/houses"]), new: true },
    part("files", "everything, the deleted files too"),
    part("message", "", ["Build the houses anew"]),
  ],
});

it("shows both ways before you've answered, and neither is yours to do yet", () => {
  open(planOf(ways()));
  expect(screen.getAllByRole("heading", { level: 3 }).map((it) => it.textContent)).toEqual(["If yes", "If no"]);
  expect(screen.getByText("Look at the lamps")).toBeTruthy();
  expect(button("Look at the lamps")).toBeNull();
  expect(button("Tick: Walk in the rain")).toBeTruthy();
  // A question is answered at its step, and isn't ticked.
  expect(button("Tick: Build it")).toBeNull();
  expect(screen.getByText("0 of 2")).toBeTruthy();
});

it("folds the way you're not going", () => {
  open(planOf(ways(), { on: "Build it by hand", answers: { "Build it": sayingYes(false) } }));
  expect(screen.getAllByRole("heading", { level: 3 }).map((it) => it.textContent)).toEqual(["If yes1 step, not needed", "If no"]);
  expect(screen.queryByText("Look at the lamps")).toBeNull();
  expect(button("Light the lamps")).toBeTruthy();
  expect(screen.getByText("Step 2 of 4, Build")).toBeTruthy();
});

it("is answered with Y or N, and not with Enter", async () => {
  const user = open(planOf(ways()));
  expect(within(screen.getByRole("main")).getByText("Did it end well?")).toBeTruthy();
  await user.keyboard("{Enter}");
  expect(api.answerStep).not.toHaveBeenCalled();
  await user.keyboard("n");
  expect(api.answerStep).toHaveBeenLastCalledWith(expect.anything(), "Build it", { verdict: "done", text: "No" }, true);
  await user.click(button("Yes")!);
  expect(api.answerStep).toHaveBeenLastCalledWith(expect.anything(), "Build it", { verdict: "done", text: "Yes" }, true);
  await user.keyboard("w");
  expect(screen.getByLabelText("What's wrong?")).toBeTruthy();
});

it("shows what you answered", () => {
  open(planOf(ways(), { answers: { "Build it": sayingYes(true) } }));
  expect(["Yes", "No", "Wrong"].map((name) => button(name)!.getAttribute("aria-pressed"))).toEqual(["true", "false", "false"]);
});

it("asks in the small box, too", async () => {
  const user = openBox(planOf(ways()));
  expect(screen.getByText("Step 1 of 2")).toBeTruthy();
  expect(screen.getByText("Did it end well?")).toBeTruthy();
  expect(button(/Done/)).toBeNull();
  await user.keyboard("{Enter}y");
  expect(api.answerStep.mock.calls).toEqual([[expect.anything(), "Build it", { verdict: "done", text: "Yes" }, true]]);
  await user.click(button("N No")!);
  expect(api.answerStep).toHaveBeenLastCalledWith(expect.anything(), "Build it", { verdict: "done", text: "No" }, true);
});

it("says which branch to commit on, and where the code is now", async () => {
  const user = open(planOf([commit]));
  for (const words of ["Commit on a new branch", "What goes in", "Everything, the deleted files too", "What to write"]) {
    expect(screen.getByText(words)).toBeTruthy();
  }
  await waitFor(() => expect(screen.getByText(/^The code is on/).textContent).toBe("The code is on feature/rain now."));
  await user.click(within(screen.getByRole("main")).getByRole("button", { name: "Copy the branch's name" }));
  expect(copyText).toHaveBeenLastCalledWith("feature/houses");
  await user.click(button("Copy Build the houses anew")!);
  expect(copyText).toHaveBeenLastCalledWith("Build the houses anew");
});

it("says when the code is on the branch already", async () => {
  runApi.runsOf.mockResolvedValue(runs({ branch: "feature/houses" }));
  open(planOf([{ ...commit, parts: [part("commit", "", ["feature/houses"])] }]));
  expect(await screen.findByText("The code is on it already.")).toBeTruthy();
  expect(screen.getByText("Commit on this branch")).toBeTruthy();
});

it("shows where to commit in the agent's words, if they aren't a branch", () => {
  open(planOf([{ ...commit, parts: [part("commit", "wherever you like")] }]));
  expect(screen.getByText("Wherever you like")).toBeTruthy();
  expect(screen.queryByText(/^Commit on/)).toBeNull();
});

it("copies the branch and the message with their numbers in the small box", async () => {
  const user = openBox(planOf([commit]));
  const lines = [...document.querySelectorAll(".part")].map((it) => it.textContent);
  expect(lines).toEqual(["On a new branch1 feature/houses", "Everything, the deleted files too", "2 Build the houses anew"]);
  await user.keyboard("2");
  expect(copyText).toHaveBeenLastCalledWith("Build the houses anew");
});
