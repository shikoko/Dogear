import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Running } from "./api";
import { StepWords } from "./StepWords";
import { part, plan, step } from "./testPlan";

const api = vi.hoisted(() => ({ runInApp: vi.fn() }));
vi.mock("./api", () => api);
const backToApp = vi.hoisted(() => vi.fn());
vi.mock("./planApi", () => ({ backToApp }));

const writeText = vi.fn<(text: string) => Promise<void>>();
const parts = [part("do", "sit on the bench", ["sit near"]), part("do", "send them away", ["busy barber strop"]), part("do", "count the lamps", ["lamps count"])];
const barber = step("Go to the barber", { parts });
const lantern = { project: "Lantern", version: "", runsCommands: ["sit", "busy"] };
const button = (name: string) => screen.getByRole("button", { name });

beforeEach(() => {
  for (const command of [api.runInApp, backToApp, writeText]) command.mockReset().mockResolvedValue(undefined);
});
afterEach(cleanup);

function words(running: Running[], shown = barber) {
  const nothing = () => {};
  const shows = plan({ on: shown.key, sections: [{ name: "", about: "", steps: [shown] }] });
  const about = { notes: [], made: [], checks: undefined, runs: null, keys: true };
  return <StepWords plan={shows} step={shown} running={running} {...about} change={async () => true} onRun={nothing} onNote={nothing} onStep={nothing} />;
}
function open(running: Running[] = [lantern], shown = barber) {
  const user = userEvent.setup();
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  return { user, ...render(words(running, shown)) };
}

it("runs a command in the app with a click, one after another", async () => {
  let finish = () => {};
  api.runInApp.mockReturnValueOnce(new Promise<void>((done) => (finish = done)));
  const { user } = open();
  await user.click(button("Run sit near in the app"));
  await user.click(button("Run busy barber strop in the app"));
  await user.click(button("Running sit near"));
  expect(api.runInApp.mock.calls).toEqual([["Lantern", "sit near"]]);
  finish();
  expect(await screen.findByRole("button", { name: "busy barber strop worked" })).toBeTruthy();
  expect(api.runInApp.mock.calls).toEqual([["Lantern", "sit near"], ["Lantern", "busy barber strop"]]);
  await user.click(button("sit near worked"));
  expect(api.runInApp).toHaveBeenCalledTimes(3);
  expect(writeText).not.toHaveBeenCalled();
});

it("says under the command why the app couldn't, until you click it again", async () => {
  api.runInApp.mockRejectedValueOnce("Lantern couldn't run \"sit near\": There's no bench here.");
  const { user } = open();
  await user.click(button("Run sit near in the app"));
  const why = await screen.findByRole("alert");
  expect(why.textContent).toContain("There's no bench here.");
  expect(why.closest("li")?.textContent).toContain("Sit on the bench");
  // Another one that worked doesn't take it away.
  await user.click(button("Run busy barber strop in the app"));
  await screen.findByRole("button", { name: "busy barber strop worked" });
  expect(screen.getByRole("alert")).toBe(why);
  await user.click(button("Run sit near in the app"));
  await screen.findByRole("button", { name: "sit near worked" });
  expect(screen.queryByRole("alert")).toBeNull();
});

it("copies a command that the app doesn't run, and all of them once it's closed", async () => {
  const { user, rerender } = open();
  await user.click(button("Copy lamps count"));
  expect(writeText).toHaveBeenCalledWith("lamps count");
  rerender(words([]));
  await user.click(button("Copy sit near"));
  expect(writeText).toHaveBeenCalledWith("sit near");
  expect(api.runInApp).not.toHaveBeenCalled();
  // The notebook stays in front.
  expect(backToApp).not.toHaveBeenCalled();
});

it("runs the commands of a step without lines, but never a commit's message", async () => {
  const { user } = open([lantern], step("Sit down", { commands: ["sit near", "sit far"] }));
  await user.click(button("Run sit far in the app"));
  expect(api.runInApp.mock.calls).toEqual([["Lantern", "sit far"]]);
  cleanup();
  open([lantern], step("Commit it", { parts: [part("message", "", ["Sit on the nearest bench"])] }));
  expect(button("Copy Sit on the nearest bench")).toBeTruthy();
});
