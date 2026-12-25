import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Listed, Running } from "./api";
import { type Way, wayAt, wayThere } from "./lib/there";
import { TakeMeThere } from "./TakeMeThere";
import { step } from "./testPlan";

const api = vi.hoisted(() => ({ takeMeThere: vi.fn(), takeMeTo: vi.fn() }));
vi.mock("./api", () => api);

const listed = { project: "Lantern", id: "bench", note: { place: { goThere: "go 1 2 3" } } } as unknown as Listed;
const writeText = vi.fn<(text: string) => Promise<void>>();

beforeEach(() => {
  api.takeMeThere.mockReset().mockResolvedValue(undefined);
  api.takeMeTo.mockReset().mockResolvedValue(undefined);
  writeText.mockReset().mockResolvedValue(undefined);
});
afterEach(cleanup);

/** As the notebook does it, with the reason it didn't work. */
function Page({ way }: { way: Way | null }) {
  const [problem, setProblem] = useState("");
  const change = (asked: Promise<void>) => asked.then(() => true, (reason: unknown) => (setProblem(String(reason)), false));
  return (
    <>
      <TakeMeThere way={way} change={change} keys />
      <p role="alert">{problem}</p>
    </>
  );
}

const app = (takesYouThere: boolean): Running[] => [{ project: "Lantern", version: "1.4", takesYouThere }];

function open(takesYouThere: boolean) {
  const user = userEvent.setup();
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  render(<Page way={wayThere(listed, app(takesYouThere))} />);
  return user;
}

it("asks the app once, with the button or with T", async () => {
  let there = () => {};
  api.takeMeThere.mockReturnValue(new Promise<void>((done) => (there = done)));
  const user = open(true);
  await user.click(screen.getByRole("button", { name: "Take me there" }));
  await user.keyboard("t");
  expect(api.takeMeThere.mock.calls).toEqual([[{ project: "Lantern", id: "bench" }]]);
  expect(screen.getByRole("button").getAttribute("aria-busy")).toBe("true");
  there();
  await waitFor(() => expect(screen.getByRole("button").getAttribute("aria-busy")).toBe("false"));
  await user.keyboard("t");
  expect(api.takeMeThere).toHaveBeenCalledTimes(2);
  expect(writeText).not.toHaveBeenCalled();
});

it("says why the app couldn't", async () => {
  api.takeMeThere.mockRejectedValue("Lantern couldn't take you there: You're in the main menu.");
  await open(true).keyboard("t");
  await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("main menu"));
  expect(screen.getByRole("button", { name: "Take me there" }).getAttribute("aria-busy")).toBe("false");
});

it("copies the command for an app that can't do it by itself", async () => {
  await open(false).click(screen.getByRole("button", { name: "Copy the way there" }));
  expect(writeText).toHaveBeenCalledWith("go 1 2 3");
  expect(await screen.findByRole("button", { name: "Copied" })).toBeTruthy();
  expect(api.takeMeThere).not.toHaveBeenCalled();
});

it("isn't there for a note without a place", () => {
  render(<Page way={wayThere({ ...listed, note: {} } as Listed, app(true))} />);
  expect(screen.queryByRole("button")).toBeNull();
});

it("goes where a step's command does", async () => {
  render(<Page way={wayAt("Lantern", step("Walk", { commands: ["go 4 5 6"] }), undefined, app(true))} />);
  const there = screen.getByRole("button", { name: "Take me there" });
  expect(there.title).toBe('Go where "go 4 5 6" takes you');
  await userEvent.click(there);
  expect(api.takeMeTo.mock.calls).toEqual([["Lantern", "go 4 5 6"]]);
  expect(api.takeMeThere).not.toHaveBeenCalled();
});
