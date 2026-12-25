import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NoteView } from "./api";
import { NoteBox } from "./NoteBox";
import type { Plan } from "./planApi";
import { menu, part, plan, step } from "./testPlan";

const notes = vi.hoisted(() => ({ noteBox: vi.fn(), discardNote: vi.fn(), saveNote: vi.fn(), onNoteBox: vi.fn(), takeMeThere: vi.fn(), takeMeTo: vi.fn() }));
vi.mock("./api", () => notes);
const api = vi.hoisted(() => ({
  answerStep: vi.fn(),
  goToStep: vi.fn(),
  writeOnStep: vi.fn(),
  backToStep: vi.fn(),
  backToApp: vi.fn(),
  planResults: vi.fn(),
  toldResults: vi.fn(),
}));
vi.mock("./planApi", () => api);
vi.mock("@tauri-apps/api/core", () => ({ convertFileSrc: (path: string) => `asset:${path}` }));

let view: NoteView;
const writeText = vi.fn<(text: string) => Promise<void>>();

beforeEach(() => {
  for (const command of [...Object.values(notes), ...Object.values(api)]) command.mockReset().mockResolvedValue(undefined);
  notes.noteBox.mockImplementation(async () => view);
  notes.onNoteBox.mockResolvedValue(() => {});
  Element.prototype.scrollIntoView = vi.fn();
  api.planResults.mockResolvedValue({ text: "How it went", notes: [] });
  writeText.mockReset().mockResolvedValue(undefined);
});
afterEach(cleanup);

async function open(rest: Partial<Plan> = {}, box: Partial<NoteView> = {}) {
  view = {
    number: 1,
    exe: "lantern.exe",
    window: "Lantern",
    project: "Lantern",
    projects: [],
    video: false,
    shortcut: "Alt+Q",
    again: true,
    picture: "",
    pictureSize: null,
    strip: [],
    seconds: 10,
    problem: "",
    step: "",
    back: false,
  talk: false,
    version: "",
    planShortcut: "Alt+A",
    plan: plan(rest),
    checks: null,
    running: [],
    ...box,
  };
  const user = userEvent.setup();
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  render(<NoteBox />);
  await screen.findByRole("main");
  return user;
}

describe("the step you're on, over the app", () => {
  it("is done with Enter, and the next one shows", async () => {
    const user = await open();
    expect(screen.getByText("Step 1 of 5")).toBeTruthy();
    api.answerStep.mockImplementation(async () => void (view = { ...view, plan: plan({ on: "Walk in the rain" }) }));
    await user.keyboard("{Enter}");
    expect(api.answerStep).toHaveBeenCalledWith(expect.anything(), "Build it", { verdict: "done" }, true);
    expect(await screen.findByText("Walk in the rain")).toBeTruthy();
  });

  it("copies a command with its number, gives the app the keyboard, and stays open", async () => {
    const user = await open();
    await user.keyboard("1");
    expect(writeText).toHaveBeenCalledWith("npm run game");
    await waitFor(() => expect(api.backToApp).toHaveBeenCalled());
    expect(notes.discardNote).not.toHaveBeenCalled();
  });

  it("stays open and says why, if the command can't be copied", async () => {
    writeText.mockRejectedValue("No clipboard");
    const user = await open();
    await user.keyboard("1");
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(api.backToApp).not.toHaveBeenCalled();
  });

  it("opens the note box for what's wrong, and Escape comes back from it", async () => {
    const user = await open();
    api.writeOnStep.mockImplementation(async () => void (view = { ...view, plan: null, back: true, step: "Step 1 of 5" }));
    await user.keyboard("w");
    expect(await screen.findByLabelText("What's wrong?")).toBeTruthy();
    expect(screen.getByText("Step 1 of 5")).toBeTruthy();
    await user.keyboard("{Escape}");
    expect(api.backToStep).toHaveBeenCalled();
    expect(notes.discardNote).not.toHaveBeenCalled();
  });

  it("copies the results at a stop, and goes on with G", async () => {
    const user = await open({ on: "Tell Claude" });
    await user.keyboard("{Enter}");
    expect(await screen.findByText("Copied. Paste it to Claude.")).toBeTruthy();
    expect(api.answerStep).not.toHaveBeenCalled();
    await user.keyboard("g");
    expect(api.answerStep).toHaveBeenCalledWith(expect.anything(), "Tell Claude", { verdict: "done" }, true);
  });

  it("takes the answer to a question", async () => {
    const user = await open({ on: "Is it too dark?" });
    await user.keyboard("wet, 1 of 2{Enter}");
    expect(api.answerStep).toHaveBeenCalledWith(expect.anything(), "Is it too dark?", { verdict: "done", text: "wet, 1 of 2" }, true);
  });

  it("goes to other steps with the arrows", async () => {
    const user = await open({ on: "Walk in the rain" });
    await user.keyboard("{ArrowRight}");
    expect(api.goToStep).toHaveBeenCalledWith(expect.anything(), "The bench");
    await user.keyboard("{ArrowLeft}");
    expect(api.goToStep).toHaveBeenLastCalledWith(expect.anything(), "Tell Claude");
  });

  it("shows the menu, the wait, what you should see and your note", async () => {
    const walk = step("Walk", {
      parts: [menu("Tools", "Go To", "Bakery"), part("wait", "a minute"), part("see", "the door opens")],
      note: "bench",
      turn: 1,
      of: 2,
    });
    const note = { text: "The bench blocks the door", status: "check", fix: "Moved the bench", picture: "picture.png" };
    const checks = { project: "Lantern", id: "bench", folder: "C:\\bench", unreadable: "", note } as NoteView["checks"];
    await open({ on: "Walk", sections: [{ name: "", about: "", steps: [walk] }] }, { checks });
    for (const words of ["Bakery", "a minute", "The door opens", "Note 1 of 2", "The bench blocks the door", "Moved the bench"]) {
      expect(screen.getByText(words)).toBeTruthy();
    }
    expect(screen.getByText("Still wrong")).toBeTruthy();
    expect(screen.getAllByRole("img")).toHaveLength(1);
  });

  it("has the key of each command beside what it's for", async () => {
    const parts = [part("do", "go to the well", ["go well"]), part("wait", "a minute"), part("do", "look"), part("do", "again", ["moon", "sun"])];
    const user = await open({ on: "Walk", sections: [{ name: "", about: "", steps: [step("Walk", { commands: ["start"], parts })] }] });
    const lines = [...document.querySelectorAll(".part")].map((it) => it.textContent);
    expect(lines).toEqual(["1 start", "Go to the well2 go well", "Look", "Again3 moon4 sun"]);
    await user.keyboard("3");
    expect(writeText).toHaveBeenCalledWith("moon");
  });

  it("takes you to where the step's note was made, and closes", async () => {
    const note = { text: "The bench blocks the door", status: "check", fix: "Moved the bench", place: { goThere: "go 1 2 3" } };
    const checks = { project: "Lantern", id: "bench", folder: "C:\\bench", unreadable: "", note } as unknown as NoteView["checks"];
    notes.takeMeThere.mockRejectedValueOnce("Lantern didn't answer.");
    const user = await open({ on: "The bench" }, { checks, running: [{ project: "Lantern", version: "", takesYouThere: true }] });
    await user.keyboard("t");
    expect((await screen.findByRole("alert")).textContent).toBe("Lantern didn't answer.");
    expect(screen.getByRole("button", { name: "T Go there" }).getAttribute("aria-busy")).toBe("false");
    expect(notes.discardNote).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "T Go there" }));
    await waitFor(() => expect(notes.discardNote).toHaveBeenCalled());
    expect(notes.takeMeThere).toHaveBeenLastCalledWith({ project: "Lantern", id: "bench" });
    expect(writeText).not.toHaveBeenCalled();
  });

  it("shows that it's going there until the app answers, and asks only once", async () => {
    let fail: (why: string) => void = () => {};
    notes.takeMeTo.mockReturnValueOnce(new Promise((_done, failed) => (fail = failed)));
    const walk = { on: "Walk", sections: [{ name: "", about: "", steps: [step("Walk", { commands: ["go 4 5 6"] })] }] };
    const user = await open(walk, { running: [{ project: "Lantern", version: "", takesYouThere: true }] });
    await user.keyboard("tt");
    const there = screen.getByRole("button", { name: "Go there" });
    expect(there.getAttribute("aria-busy")).toBe("true");
    expect(there.querySelector(".turning")).toBeTruthy();
    expect(notes.takeMeTo).toHaveBeenCalledTimes(1);
    fail("Lantern didn't answer.");
    expect((await screen.findByRole("alert")).textContent).toBe("Lantern didn't answer.");
    // Trying again takes the reason away.
    await user.keyboard("t");
    expect(notes.takeMeTo).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(notes.discardNote).toHaveBeenCalled());
  });

  it("takes you where the step's command goes", async () => {
    notes.takeMeTo.mockResolvedValue(undefined);
    const walk = { on: "Walk", sections: [{ name: "", about: "", steps: [step("Walk", { commands: ["go 4 5 6"] })] }] };
    const user = await open(walk, { running: [{ project: "Lantern", version: "", takesYouThere: true }] });
    await user.keyboard("t");
    await waitFor(() => expect(notes.discardNote).toHaveBeenCalled());
    expect(notes.takeMeTo).toHaveBeenLastCalledWith("Lantern", "go 4 5 6");
  });

  it("copies the way there for an app that can't go by itself", async () => {
    const note = { text: "The bench blocks the door", status: "new", place: { goThere: "go 1 2 3" } };
    const checks = { project: "Lantern", id: "bench", folder: "C:\\bench", unreadable: "", note } as unknown as NoteView["checks"];
    const user = await open({ on: "The bench" }, { checks, running: [{ project: "Lantern", version: "1.4", takesYouThere: false }] });
    await user.keyboard("t");
    expect(writeText).toHaveBeenCalledWith("go 1 2 3");
    await waitFor(() => expect(notes.discardNote).toHaveBeenCalled());
    expect(notes.takeMeThere).not.toHaveBeenCalled();
  });

  it("says when the app is older than the plan", async () => {
    await open({}, { version: "0.4.11" });
    expect(screen.getByRole("alert").textContent).toBe("This is 0.4.11, and the plan is for 0.4.12.");
  });

  it.each(["0.4.12", "0.4.12.28", "0.5", "nightly", ""])("says nothing when the app is %j", async (version) => {
    await open({}, { version });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("has a key for the first nine commands", async () => {
    const commands = Array.from({ length: 11 }, (_, index) => `go ${index + 1}`);
    const user = await open({ sections: [{ name: "", about: "", steps: [step("Build it", { commands })] }] });
    expect(screen.queryByText("go 10")).toBeNull();
    await user.keyboard("9");
    expect(writeText).toHaveBeenCalledWith("go 9");
  });
});
