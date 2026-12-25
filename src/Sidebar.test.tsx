import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import type { Plan } from "./planApi";
import { Sidebar } from "./Sidebar";
import { plan, step } from "./testPlan";

afterEach(cleanup);

const onPlan = vi.fn();
const sidebar = (plans: Plan[], planOn: string | null = null) => (
  <Sidebar overall="home" onOverall={vi.fn()} notes={[]} status={undefined} onStatus={vi.fn()} plans={plans} planOn={planOn} onPlan={onPlan} onAddPlan={vi.fn()}>
    {null}
  </Sidebar>
);
/** What's between the heading and Add a plan. */
function listed() {
  const all = screen.getAllByRole("button").map((it) => it.textContent.trim());
  return all.slice(all.indexOf("Statistics") + 1, all.indexOf("Add a plan"));
}

const part = (number: number, rest: Partial<Plan> = {}) => plan({ name: `part-${number}`, title: `Rain, part ${number} of 5`, ...rest });
const answered = (told: boolean): Partial<Plan> => ({
  sections: [{ name: "", about: "", steps: [step("Look")] }],
  answers: { Look: { verdict: "done", told } },
});

it("lists every plan with something left, in the order the app gives them", async () => {
  render(sidebar([1, 2, 3, 4, 5].map((number) => part(number))));
  expect(listed()).toEqual([1, 2, 3, 4, 5].map((number) => `Rain, part ${number} of 5 5`));
  await userEvent.click(screen.getByRole("button", { name: /part 1 of 5/ }));
  expect(onPlan).toHaveBeenCalledWith(expect.objectContaining({ name: "part-1" }));
});

it("starts a part with its number if its title doesn't", () => {
  const well = { part: { number: 2, of: null } };
  const titles = ["Rain, part 2: the well", "Part 2: The well", "2. The well", "2/5 The well", "The well"];
  render(sidebar(titles.map((title, at) => plan({ name: `${at}`, title, ...well }))));
  expect(listed()).toEqual(["2. Rain, part 2: the well 5", "Part 2: The well 5", "2. The well 5", "2/5 The well 5", "2. The well 5"]);
});

it("puts a plan under Finished once Claude has its results", async () => {
  const unread = plan({ name: "broken", title: "", branch: "", sections: [], unreadable: "There are no steps in this plan." });
  render(sidebar([part(1, answered(true)), part(2, answered(false)), part(3), unread]));
  expect(listed()).toEqual(["Rain, part 2 of 5 0", "Rain, part 3 of 5 5", "broken 0", "Finished 1"]);
  await userEvent.click(screen.getByRole("button", { name: /^Finished/ }));
  expect(listed().slice(-2)).toEqual(["Finished 1", "Rain, part 1 of 5"]);
  expect(screen.getByTitle("Finished")).toBeTruthy();
  await userEvent.click(screen.getByRole("button", { name: /^Finished/ }));
  expect(listed().at(-1)).toBe("Finished 1");
});

it("keeps the plan that's open where it is", () => {
  const plans = [part(1, answered(true)), part(2)];
  const { rerender } = render(sidebar(plans, "Lantern/part-1"));
  expect(listed()).toEqual(["Rain, part 1 of 5", "Rain, part 2 of 5 5"]);
  rerender(sidebar(plans));
  expect(listed()).toEqual(["Rain, part 2 of 5 5", "Finished 1"]);
});

it("puts a plan that you ended under Finished, with steps left", async () => {
  render(sidebar([part(1, { ended: true }), part(2)]));
  expect(listed()).toEqual(["Rain, part 2 of 5 5", "Finished 1"]);
  await userEvent.click(screen.getByRole("button", { name: /^Finished/ }));
  expect(screen.getByTitle("You ended it")).toBeTruthy();
});
