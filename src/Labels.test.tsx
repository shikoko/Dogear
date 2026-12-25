import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Listed } from "./api";
import { Notebook } from "./Notebook";

const api = vi.hoisted(() => ({
  overview: vi.fn(),
  notes: vi.fn(),
  fixedNotes: vi.fn(),
  givenToClaude: vi.fn(),
  labelNote: vi.fn(),
  renamePart: vi.fn(),
  onChanged: vi.fn(),
}));
vi.mock("./api", () => api);
vi.mock("./planApi", () => ({ plans: async () => [] }));
vi.mock("@tauri-apps/api/window", () => ({ getCurrentWindow: () => ({ isMaximized: async () => false }) }));
vi.mock("@tauri-apps/api/core", () => ({ convertFileSrc: (path: string) => path }));

function note(id: string, text: string, rest: Partial<Listed["note"]> = {}, project = "Town"): Listed {
  const empty = { fix: "", app: "a.exe", window: "", at: `2026-12-24T10:0${id}:00Z`, picture: "", clip: "", frames: [], clipSeconds: 0, problem: "" };
  return { project, id, folder: id, unreadable: "", note: { ...empty, text, status: "claude", ...rest } };
}
const LAMP = note("1", "The lamp shines through the wall", { kind: "look", part: "Lamps", place: { area: "Harbour" } });
const SLOW = note("2", "It stutters by the lamps", { kind: "speed", part: "Lamps", place: { area: "Harbour" } });
const BAG = note("3", "The bag is empty", { kind: "behaviour", part: "Bag", place: { area: "Old well" } });
const NEW = note("4", "The bench blocks the door", { status: "new", place: { area: "Old well" } });

beforeEach(() => {
  for (const command of Object.values(api)) command.mockReset().mockResolvedValue(undefined);
  const settings = { shortcut: "Alt+Q", apps: [{ exe: "a.exe", project: "Town" }], names: {} };
  const problems = { recordingProblem: "", settingsProblem: "", shortcutProblem: "" };
  api.overview.mockResolvedValue({ settings, recording: null, waitingFor: null, running: [], update: { stage: "idle" }, ...problems });
  api.fixedNotes.mockResolvedValue([]);
  api.onChanged.mockResolvedValue(() => {});
  localStorage.clear();
  Element.prototype.scrollIntoView = vi.fn(async () => {});
});
afterEach(cleanup);

async function open(...notes: Listed[]) {
  api.notes.mockResolvedValue(notes);
  const user = userEvent.setup();
  render(<Notebook />);
  await user.click(await screen.findByRole("button", { name: /^All \d/ }));
  return { user, press: (name: string | RegExp) => user.click(button(name)) };
}
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const cards = () => [...document.querySelectorAll(".list .card strong")].map((it) => it.textContent);
const headings = () => [...document.querySelectorAll(".list section > h2")].map((it) => it.textContent);
const title = () => screen.getByRole("heading", { level: 1 }).textContent;

describe("labels", () => {
  it("shows only the notes you look for, and what you look for once the filter is closed", async () => {
    const { press } = await open(LAMP, SLOW, BAG, NEW);
    await press("Filter");
    const names = [...document.querySelectorAll(".filters section")].map((it) => it.getAttribute("aria-label"));
    expect(names).toEqual(["Kind", "Part", "Place"]);
    await press("Lamps 2");
    expect(cards()).toEqual(["It stutters by the lamps", "The lamp shines through the wall"]);
    // How many there are of each kind, among the lamps.
    expect(button("Speed 1").getAttribute("aria-pressed")).toBe("false");
    expect(button("Behaviour 0")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Copy \d+ new/ })).toBeNull();
    await press("Speed 1");
    expect(title()).toBe("It stutters by the lamps");
    await press("Filter");
    await press("Lamps");
    await press("Speed");
    expect(cards()).toHaveLength(4);
  });

  it("says so when no note has it all, and shows them all again", async () => {
    const { press } = await open(LAMP, SLOW, BAG);
    await press("Filter");
    await press("Bag 1");
    await press("Look 0");
    expect(title()).toBe("No note has all of that");
    await press("Show all the notes");
    expect(cards()).toHaveLength(3);
  });

  it("puts the notes in other groups and in another order, also the next time", async () => {
    const { press } = await open(LAMP, SLOW, BAG, NEW);
    expect(headings()).toEqual(["With Claude", "New"]);
    await press("By Status");
    await press("Part");
    expect(headings()).toEqual(["Lamps2", "Bag1", "No label yet1"]);
    expect(button(/The bench blocks the door/).textContent).toMatch(/doorNew, ./);
    await press("By Part");
    await press("Oldest first");
    expect(cards()[0]).toBe("The lamp shines through the wall");
    cleanup();
    await open(LAMP, SLOW, BAG, NEW);
    expect([headings()[0], cards()[0]]).toEqual(["Lamps2", "The lamp shines through the wall"]);
  });

  it("gives a part another name in each project that has it", async () => {
    const { user, press } = await open(LAMP, note("5", "Too dark", { kind: "look", part: "Lamps" }, "Garden"));
    await press("By Status");
    await press("Part");
    await press("Rename Lamps");
    await user.keyboard("Lights{Enter}");
    expect(api.renamePart.mock.calls).toEqual([["Garden", "Lamps", "Lights"], ["Town", "Lamps", "Lights"]]);
  });

  it("lets you say what a note is about", async () => {
    const { user, press } = await open(NEW, LAMP, BAG);
    await press(/The bench blocks the door/);
    expect(screen.getByText("Claude adds the labels when it looks at your notes.")).toBeTruthy();
    await press("Do it yourself");
    await press("Idea");
    expect(api.labelNote).toHaveBeenLastCalledWith(NEW, "idea", "");
    await press("Lamps");
    expect(api.labelNote).toHaveBeenLastCalledWith(NEW, "", "Lamps");
    await user.type(screen.getByRole("textbox", { name: "Another part" }), "Benches{Enter}");
    expect(api.labelNote).toHaveBeenLastCalledWith(NEW, "", "Benches");
    expect(button("Do it yourself")).toBeTruthy();

    // Pressing what it has takes it away.
    await press(/The bag is empty/);
    await press("Change");
    await press("Behaviour");
    expect(api.labelNote).toHaveBeenLastCalledWith(BAG, "", "Bag");
    await press("Done");
    expect(api.labelNote).toHaveBeenCalledTimes(4);
  });

  it("tells you where the labels come from when there are none", async () => {
    const { press } = await open(NEW);
    await press("Filter");
    expect(screen.getByText(/^Claude adds a kind and a part/)).toBeTruthy();
  });

  it("says what the app told about the moment", async () => {
    const place = { area: "Harbour", level: "Town", lookingAt: { name: "street lamp" }, weather: "clear (set by hand)", longestFrameMs: 830 };
    await open(note("1", "It stutters", { place }));
    const details = within(screen.getByRole("main"));
    const said = details.getAllByRole("term").map((it) => [it.textContent, it.nextSibling?.textContent].join(": "));
    expect(said.slice(2)).toEqual(["Frames: Stood still for 0.8 s", "Place: Harbour", "Looking at: Street lamp", "Weather: Clear"]);
  });
});
