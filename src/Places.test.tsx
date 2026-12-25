import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Running } from "./api";
import { StepBox } from "./StepBox";
import { StepWords } from "./StepWords";
import { part, plan, step } from "./testPlan";

const api = vi.hoisted(() => ({ runInApp: vi.fn(), takeMeThere: vi.fn(), takeMeTo: vi.fn() }));
vi.mock("./api", () => api);
const plans = vi.hoisted(() => ({ backToApp: vi.fn(), answerStep: vi.fn(), goToStep: vi.fn(), writeOnStep: vi.fn(), planResults: vi.fn(), toldResults: vi.fn() }));
vi.mock("./planApi", () => plans);

const writeText = vi.fn<(text: string) => Promise<void>>();
const onClose = vi.fn();
const there = (command: string) => part("there", "", [command]);
const baker = step("Go to the baker from the harbour", {
  parts: [part("do", "go to the harbour"), there("go 1 2 3"), part("do", "make it night", ["day 22:00"]), part("do", "go to the baker"), there("go baker"), part("do", "and once more"), there("go baker")],
});
const well = step("Look down the well", { parts: [there("go 4 5 6")] });
const lantern: Running = { project: "Lantern", version: "", takesYouThere: true, runsCommands: ["go", "day"] };

beforeEach(() => {
  localStorage.clear();
  for (const command of [...Object.values(api), ...Object.values(plans), writeText]) command.mockReset().mockResolvedValue(undefined);
  onClose.mockReset();
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

function typing() {
  const user = userEvent.setup();
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  return user;
}
const showing = (on = baker) => plan({ on: on.key, sections: [{ name: "", about: "", steps: [on] }] });
const nothing = () => {};

function inBox(on = baker, running = [lantern]) {
  const user = typing();
  const about = { checks: null, version: "", shortcut: "Alt+A", draft: undefined, fresh: false };
  render(<StepBox plan={showing(on)} running={running} {...about} onDraft={nothing} onChanged={async () => {}} onClose={onClose} />);
  return user;
}
function inNotebook(on = baker, running = [lantern], keys = true) {
  const user = typing();
  const about = { notes: [], made: [], checks: undefined, runs: null, keys };
  render(<StepWords plan={showing(on)} step={on} running={running} {...about} change={async () => true} onRun={nothing} onNote={nothing} onStep={nothing} />);
  return user;
}
const went = () => api.takeMeTo.mock.calls.map(([, command]) => String(command));

describe("the places of a step, in the notebook", () => {
  const names = () => screen.getAllByRole("button", { name: /Go there|Copy spot|Copied/ }).map((it) => it.getAttribute("aria-label"));

  it("each has a button in its line, and T goes to the next one", async () => {
    const user = inNotebook();
    expect(names()).toEqual(["Go there", "Go there", "Go there"]);
    expect([...document.querySelectorAll(".step-parts > li")].map((it) => it.querySelectorAll(".there").length)).toEqual([1, 0, 1, 1]);
    expect(document.body.textContent).not.toMatch(/go (1|baker)/);
    await user.keyboard("t");
    await waitFor(() => expect(names()).toEqual(["Go there again", "Go there", "Go there"]));
    await user.keyboard("t");
    await waitFor(() => expect(names()).toEqual(["Go there again", "Go there again", "Go there"]));
    // You can go back to any of them, and T still goes on.
    await user.click(screen.getAllByRole("button", { name: "Go there again" })[0]!);
    await waitFor(() => expect(went()).toHaveLength(3));
    await user.keyboard("t");
    await waitFor(() => expect(names()).toEqual(Array(3).fill("Go there again")));
    expect(went()).toEqual(["go 1 2 3", "go baker", "go 1 2 3", "go baker"]);
    expect(api.takeMeTo).toHaveBeenLastCalledWith("Lantern", "go baker", false);
  });

  it("says in its line why the app couldn't, and hasn't been there then", async () => {
    api.takeMeTo.mockRejectedValueOnce("Lantern couldn't take you there: The door is shut.");
    const user = inNotebook();
    await user.keyboard("t");
    const why = await screen.findByRole("alert");
    expect(why.closest("li")?.textContent).toContain("Go to the harbour");
    expect(names()[0]).toBe("Go there");
    await user.keyboard("t");
    await waitFor(() => expect(names()[0]).toBe("Go there again"));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("copies the way to a place that the app can't take you to", async () => {
    const user = inNotebook(baker, [{ ...lantern, runsCommands: [] }]);
    expect(names()).toEqual(["Go there", "Copy spot", "Copy spot"]);
    await user.click(screen.getAllByRole("button", { name: "Copy spot" })[0]!);
    await waitFor(() => expect(names()).toEqual(["Go there", "Copied", "Copy spot"]));
    expect(writeText).toHaveBeenCalledWith("go baker");
    expect(plans.backToApp).not.toHaveBeenCalled();
    expect(api.takeMeTo).not.toHaveBeenCalled();
  });

  it("leaves T alone while you type what's wrong", async () => {
    await inNotebook(baker, [lantern], false).keyboard("t");
    expect(api.takeMeTo).not.toHaveBeenCalled();
  });
});

describe("the places of a step, in the small box", () => {
  const chips = () => [...document.querySelectorAll(".command")].map((it) => it.getAttribute("aria-label") ?? it.textContent);

  it("have numbers like the commands, and it stays open while there's more to do", async () => {
    const user = inBox();
    expect(chips()).toEqual(["1 Go there", "2 day 22:00", "3 Go there", "4 Go there"]);
    await user.keyboard("t");
    await waitFor(() => expect(chips()[0]).toBe("1 Go there again"));
    await user.keyboard("2");
    await waitFor(() => expect(api.runInApp).toHaveBeenCalledWith("Lantern", "day 22:00"));
    await user.keyboard("t");
    await waitFor(() => expect(chips()[2]).toBe("3 Go there again"));
    await user.keyboard("1");
    await user.keyboard("t");
    await waitFor(() => expect(chips()[3]).toBe("4 Go there again"));
    expect(went()).toEqual(["go 1 2 3", "go baker", "go 1 2 3", "go baker"]);
    for (const call of api.takeMeTo.mock.calls) expect(call[2]).toBe(true);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("closes after T if that's all there is to do", async () => {
    const user = inBox(well);
    await user.keyboard("t");
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(api.takeMeTo.mock.calls).toEqual([["Lantern", "go 4 5 6", false]]);
  });

  it("shows that it's going there until the app answers, and asks only once", async () => {
    let fail: (why: string) => void = () => {};
    api.takeMeTo.mockReturnValueOnce(new Promise((_done, failed) => (fail = failed)));
    const user = inBox(well);
    await user.keyboard("tt");
    const key = () => screen.getByRole("button", { name: "Go there" });
    expect(key().getAttribute("aria-busy")).toBe("true");
    expect(key().querySelector(".turning")).toBeTruthy();
    expect(screen.getByRole("button", { name: "1 Going there" })).toBeTruthy();
    expect(api.takeMeTo).toHaveBeenCalledTimes(1);
    fail("Lantern didn't answer.");
    expect((await screen.findByRole("alert")).textContent).toBe("Lantern didn't answer.");
    expect(onClose).not.toHaveBeenCalled();
    // Trying again takes the reason away.
    await user.keyboard("t");
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("copies the way for an app that can't go, and gives it the keyboard", async () => {
    const user = inBox(baker, []);
    expect(chips()).toEqual(["1 Copy spot", "2 day 22:00", "3 Copy spot", "4 Copy spot"]);
    await user.keyboard("t");
    await waitFor(() => expect(plans.backToApp).toHaveBeenCalledTimes(1));
    expect(writeText).toHaveBeenLastCalledWith("go 1 2 3");
    expect(chips()[0]).toBe("1 Copied");
    expect(onClose).not.toHaveBeenCalled();
    cleanup();
    await inBox(well, []).keyboard("t");
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(writeText).toHaveBeenLastCalledWith("go 4 5 6");
  });

  it("stays open after T goes back to a note, if the step has commands too", async () => {
    const note = { text: "The bench is gone", status: "check", fix: "Put it back", place: { goThere: "go 7 8 9" } };
    const checks = { project: "Lantern", id: "bench", folder: "", unreadable: "", note } as never;
    const on = step("The bench", { note: "bench", commands: ["day 22:00"] });
    const user = typing();
    render(<StepBox plan={showing(on)} checks={checks} running={[lantern]} version="" shortcut="" draft={undefined} fresh={false} onDraft={nothing} onChanged={async () => {}} onClose={onClose} />);
    await user.keyboard("t");
    await waitFor(() => expect(api.takeMeThere.mock.calls).toEqual([[{ project: "Lantern", id: "bench" }, true]]));
    expect(onClose).not.toHaveBeenCalled();
  });
});
