import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Plan } from "./planApi";
import { PlanPage } from "./PlanPage";
import { plan } from "./testPlan";

const api = vi.hoisted(() => ({ answerStep: vi.fn(), endPlan: vi.fn(), goToStep: vi.fn(), planResults: vi.fn(), toldResults: vi.fn() }));
vi.mock("./planApi", () => api);

const NEXT = plan({ name: "part-2", title: "Part 2: The well", part: { number: 2, of: 5 } });
const KEYS = ["Build it", "Tell Claude", "Walk in the rain", "The bench", "Is it too dark?"];
const answers = (told: boolean, keys = KEYS): Plan["answers"] => Object.fromEntries(keys.map((key) => [key, { verdict: "done", told }]));

const onNext = vi.fn();
const writeText = vi.fn<(text: string) => Promise<void>>();
let now: Plan;
/** What it goes on with. */
let next: Plan | undefined;

function open(rest: Partial<Plan>) {
  now = plan({ part: { number: 1, of: 5 }, ...rest });
  const page = () => <PlanPage plan={now} others={[NEXT]} next={next} onNext={onNext} notes={[]} running={[]} change={change} onPlan={vi.fn()} onNote={vi.fn()} />;
  const { rerender } = render(page());
  async function change(asked: Promise<void>) {
    await asked;
    rerender(page());
    return true;
  }
  const user = userEvent.setup({ advanceTimers: (ms) => vi.isFakeTimers() && vi.advanceTimersByTime(ms) });
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  return user;
}
const title = () => screen.getByRole("heading", { level: 1 }).textContent;
const button = (name: string | RegExp) => screen.queryByRole("button", { name });
const tile = (name: string) => screen.getByRole("heading", { name }).parentElement?.querySelector(".number")?.getAttribute("aria-label");
const press = async (user: ReturnType<typeof open>, name: string) => user.click(screen.getByRole("button", { name }));

beforeEach(() => {
  next = NEXT;
  for (const command of [...Object.values(api), onNext, writeText]) command.mockReset().mockResolvedValue(undefined);
  // As the app does it.
  api.endPlan.mockImplementation(async (_: Plan, ended: boolean) => void (now = { ...now, ended, on: ended ? "" : "Tell Claude" }));
  api.goToStep.mockImplementation(async (_: Plan, on: string) => void (now = { ...now, on }));
  api.planResults.mockResolvedValue({ text: "How it went", notes: [] });
  api.toldResults.mockImplementation(async () => {
    now = { ...now, answers: Object.fromEntries(Object.entries(now.answers).map(([key, it]) => [key, { ...it, told: true }])) };
  });
  Element.prototype.scrollIntoView = vi.fn(async () => {});
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it("ends a plan with steps left, and goes on with it", async () => {
  const user = open({ answers: answers(false, ["Build it"]), on: "Tell Claude" });
  expect(button("Go to part 2")).toBeNull();
  await press(user, "End plan");
  expect(api.endPlan).toHaveBeenCalledWith(expect.anything(), true);
  await waitFor(() => expect(title()).toBe("You ended this plan"));
  expect(tile("Not tested")).toBe("4");
  expect(button(/^Copy results so far/)).toBeNull();
  await press(user, "Go on with it");
  expect(api.endPlan).toHaveBeenLastCalledWith(expect.anything(), false);
  await waitFor(() => expect(title()).toBe("Tell Claude"));
  expect(button("End plan")).toBeTruthy();
});

it("comes back to the end from the last step of a plan you ended", async () => {
  const user = open({ ended: true, on: "The bench" });
  await user.keyboard("{ArrowRight}");
  await waitFor(() => expect(title()).toBe("Is it too dark?"));
  await press(user, "Next step");
  await waitFor(() => expect(title()).toBe("You ended this plan"));
});

it("goes to the next part once this one is over", async () => {
  const user = open({ answers: answers(false), on: "" });
  expect(title()).toBe("That's the whole plan");
  expect(button("Go to part 2")).toBeNull();
  await press(user, "End plan");
  await waitFor(() => expect(button("Go to part 2")).toBeTruthy());
  expect(button("End plan")).toBeNull();
  await press(user, "Go to part 2");
  expect(onNext).toHaveBeenCalledTimes(1);
});

it("has nothing to end once Claude has the results", () => {
  open({ answers: answers(true), on: "" });
  expect(screen.getByText("Claude has the results.")).toBeTruthy();
  expect(button("Go to part 2")).toBeTruthy();
  expect(button("End plan")).toBeNull();
  expect(button("Go on with it")).toBeNull();
});

/** Lets time go by, with what the app does in it. */
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

it("goes on by itself once the results are copied, and not before", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const user = open({ answers: answers(false), on: "" });
  await wait(20_000);
  expect(onNext).not.toHaveBeenCalled();
  await user.keyboard("{Enter}");
  await screen.findByText("The results are copied. Paste them to Claude.");
  expect(writeText).toHaveBeenCalledWith("How it went");
  await wait(3000);
  expect(onNext).not.toHaveBeenCalled();
  await wait(2500);
  expect(onNext).toHaveBeenCalledTimes(1);
});

it("stays after you ended the plan, so that you can take it back", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const user = open({ answers: answers(true, ["Build it"]), on: "Tell Claude" });
  await press(user, "End plan");
  await waitFor(() => expect(title()).toBe("You ended this plan"));
  await wait(20_000);
  expect(onNext).not.toHaveBeenCalled();
  expect(button("Go on with it")).toBeTruthy();
});

it("stays if you want to", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  next = undefined;
  const user = open({ answers: answers(false), on: "" });
  await user.keyboard("{Enter}");
  await press(user, "Stay here");
  await wait(20_000);
  expect(onNext).not.toHaveBeenCalled();
  expect(button("Stay here")).toBeNull();
  // Then Enter goes on.
  expect(button("Go Home")).toBeTruthy();
  await user.keyboard("{Enter}");
  expect(onNext).toHaveBeenCalledTimes(1);
});

it("stays at the end of a plan you open again, without drawing the tick", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  open({ answers: answers(true), on: "" });
  expect(document.querySelector(".shows-tick")?.className).not.toContain("draws");
  await wait(20_000);
  expect(onNext).not.toHaveBeenCalled();
});

it("draws the tick after your last answer", async () => {
  api.answerStep.mockImplementation(async () => void (now = { ...now, on: "", answers: answers(false) }));
  const user = open({ answers: answers(false, KEYS.slice(0, 4)), on: "Is it too dark?" });
  await press(user, "Skip it");
  await waitFor(() => expect(title()).toBe("That's the whole plan"));
  expect(document.querySelector(".shows-tick")?.className).toContain("draws");
});
