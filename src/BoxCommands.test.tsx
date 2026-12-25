import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { StepBox } from "./StepBox";
import { part, plan, step } from "./testPlan";

const api = vi.hoisted(() => ({ runInApp: vi.fn(), takeMeThere: vi.fn(), takeMeTo: vi.fn() }));
vi.mock("./api", () => api);
const plans = vi.hoisted(() => ({ backToApp: vi.fn(), answerStep: vi.fn(), goToStep: vi.fn(), writeOnStep: vi.fn(), planResults: vi.fn(), toldResults: vi.fn() }));
vi.mock("./planApi", () => plans);

const writeText = vi.fn<(text: string) => Promise<void>>();
const onClose = vi.fn();
const parts = [part("do", "make it day", ["day 14:30"]), part("do", "open the shop", ["shop open"]), part("do", "count the lamps", ["lamps count"]), part("do", "list them", ["lamps list"])];
const walk = { on: "Walk", sections: [{ name: "", about: "", steps: [step("Walk", { parts })] }] };

beforeEach(() => {
  for (const command of [...Object.values(api), ...Object.values(plans), writeText]) command.mockReset().mockResolvedValue(undefined);
  onClose.mockReset();
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

function open() {
  const user = userEvent.setup();
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  const running = [{ project: "Lantern", version: "", runsCommands: ["day", "shop"] }];
  render(<StepBox plan={plan(walk)} checks={null} version="" shortcut="Alt+A" running={running} draft={undefined} onDraft={() => {}} fresh={false} onChanged={async () => {}} onClose={onClose} />);
  return user;
}

it("runs a command in the app with its number, one after another, and stays open", async () => {
  let finish = () => {};
  api.runInApp.mockReturnValueOnce(new Promise<void>((done) => (finish = done)));
  const user = open();
  await user.keyboard("1");
  expect(screen.getByRole("button", { name: "Running day 14:30" }).getAttribute("aria-busy")).toBe("true");
  // A second press does nothing until it's done, and the next one waits for its turn.
  await user.keyboard("12");
  expect(screen.getByRole("button", { name: "Running shop open" })).toBeTruthy();
  expect(api.runInApp.mock.calls).toEqual([["Lantern", "day 14:30"]]);
  finish();
  expect(await screen.findByRole("button", { name: "shop open worked" })).toBeTruthy();
  expect(api.runInApp.mock.calls).toEqual([["Lantern", "day 14:30"], ["Lantern", "shop open"]]);
  await user.click(screen.getByRole("button", { name: "day 14:30 worked" }));
  expect(api.runInApp).toHaveBeenCalledTimes(3);
  expect(writeText).not.toHaveBeenCalled();
  expect(onClose).not.toHaveBeenCalled();
});

it("says why the app couldn't, until you press another", async () => {
  api.runInApp.mockRejectedValueOnce("Lantern couldn't run it: You're in the main menu.");
  const user = open();
  await user.keyboard("1");
  expect((await screen.findByRole("alert")).textContent).toContain("You're in the main menu.");
  expect(screen.getByRole("button", { name: "1 day 14:30" }).getAttribute("aria-busy")).toBe("false");
  await user.keyboard("2");
  await screen.findByRole("button", { name: "shop open worked" });
  expect(screen.queryByRole("alert")).toBeNull();
});

it("copies a command that the app doesn't run, gives the app the keyboard, and stays open", async () => {
  const user = open();
  await user.keyboard("3");
  expect(await screen.findByRole("button", { name: "Copied lamps count" })).toBeTruthy();
  expect(writeText).toHaveBeenCalledWith("lamps count");
  await user.keyboard("4");
  // Only the last one can be pasted.
  expect(await screen.findByRole("button", { name: "Copied lamps list" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Copied lamps count" })).toBeNull();
  await waitFor(() => expect(plans.backToApp).toHaveBeenCalledTimes(2));
  expect(api.runInApp).not.toHaveBeenCalled();
  expect(onClose).not.toHaveBeenCalled();
});
