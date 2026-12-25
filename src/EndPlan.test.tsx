import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Plan } from "./planApi";
import { PlanPage } from "./PlanPage";
import { plan } from "./testPlan";

const api = vi.hoisted(() => ({ endPlan: vi.fn(), goToStep: vi.fn(), planResults: vi.fn(), toldResults: vi.fn() }));
vi.mock("./planApi", () => api);

const NEXT = plan({ name: "part-2", title: "Part 2: The well", part: { number: 2, of: 5 } });
const KEYS = ["Build it", "Tell Claude", "Walk in the rain", "The bench", "Is it too dark?"];
const answers = (told: boolean, keys = KEYS): Plan["answers"] => Object.fromEntries(keys.map((key) => [key, { verdict: "done", told }]));

const onPlan = vi.fn();
let now: Plan;

function open(rest: Partial<Plan>) {
  now = plan({ part: { number: 1, of: 5 }, ...rest });
  const page = () => <PlanPage plan={now} others={[NEXT]} next={NEXT} notes={[]} running={[]} change={change} onPlan={onPlan} onNote={vi.fn()} />;
  const { rerender } = render(page());
  async function change(asked: Promise<void>) {
    await asked;
    rerender(page());
    return true;
  }
  return userEvent.setup();
}
const title = () => screen.getByRole("heading", { level: 1 }).textContent;
const button = (name: string | RegExp) => screen.queryByRole("button", { name });
const press = async (user: ReturnType<typeof open>, name: string) => user.click(screen.getByRole("button", { name }));

beforeEach(() => {
  for (const command of [...Object.values(api), onPlan]) command.mockReset().mockResolvedValue(undefined);
  // As the app does it.
  api.endPlan.mockImplementation(async (_: Plan, ended: boolean) => void (now = { ...now, ended, on: ended ? "" : "Tell Claude" }));
  api.goToStep.mockImplementation(async (_: Plan, on: string) => void (now = { ...now, on }));
  Element.prototype.scrollIntoView = vi.fn(async () => {});
});
afterEach(cleanup);

it("ends a plan with steps left, and goes on with it", async () => {
  const user = open({ answers: answers(false, ["Build it"]), on: "Tell Claude" });
  expect(button("Go to part 2")).toBeNull();
  await press(user, "End plan");
  expect(api.endPlan).toHaveBeenCalledWith(expect.anything(), true);
  await waitFor(() => expect(title()).toBe("You ended this plan"));
  expect(screen.getByText("4 not tested")).toBeTruthy();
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
  expect(onPlan).toHaveBeenCalledWith(NEXT);
});

it("has nothing to end once Claude has the results", () => {
  open({ answers: answers(true), on: "" });
  expect(screen.getByText("This plan is finished, and Claude has the results.")).toBeTruthy();
  expect(button("Go to part 2")).toBeTruthy();
  expect(button("End plan")).toBeNull();
  expect(button("Go on with it")).toBeNull();
});
