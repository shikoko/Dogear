import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Fixed, Listed, Status } from "./api";
import { Notebook } from "./Notebook";
import type { Plan } from "./planApi";
import { plan } from "./testPlan";

const api = vi.hoisted(() => ({ overview: vi.fn(), notes: vi.fn(), fixedNotes: vi.fn(), givenToClaude: vi.fn(), onChanged: vi.fn() }));
const planApi = vi.hoisted(() => ({ plans: vi.fn(), goToStep: vi.fn() }));
vi.mock("./api", () => api);
vi.mock("./planApi", () => planApi);
vi.mock("@tauri-apps/api/window", () => ({ getCurrentWindow: () => ({ isMaximized: async () => false }) }));
vi.mock("@tauri-apps/api/core", () => ({ convertFileSrc: (path: string) => `asset:${path}` }));

function note(text: string, status: Status, words: Partial<Listed["note"]> = {}, project = "Lantern"): Listed {
  const empty = { fix: "", app: "a.exe", window: "", at: `at ${text}`, picture: "picture.png", clip: "", frames: [], clipSeconds: 0, problem: "" };
  return { project, id: text, folder: `C:\\Dogear\\${text}`, unreadable: "", note: { ...empty, text, status, ...words } };
}

const DAY = 86_400_000;
const time = (days: number) => new Date(Date.now() - days * DAY).toISOString();
const fixed = (days: number, words: Partial<Fixed> = {}): Fixed => ({ project: "Lantern", at: time(days + 0.01), fixedAt: time(days), tries: 1, moved: [], ...words });
const writeText = vi.fn<(text: string) => Promise<void>>();

beforeEach(() => {
  localStorage.clear();
  for (const command of [...Object.values(api), ...Object.values(planApi)]) command.mockReset().mockResolvedValue(undefined);
  const settings = { shortcut: "Alt+Q", seconds: 10, paused: false, apps: [{ exe: "a.exe", project: "Lantern" }], names: {} };
  const problems = { recordingProblem: "", settingsProblem: "", shortcutProblem: "" };
  api.overview.mockResolvedValue({ settings, folder: "", recording: null, waitingFor: null, secondsRange: [3, 30], running: [], update: { stage: "idle" }, ...problems });
  api.onChanged.mockResolvedValue(() => {});
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    disconnect() {}
  });
  writeText.mockReset().mockResolvedValue(undefined);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function open(notes: Listed[], all: Fixed[] = [], plans: Plan[] = []) {
  api.notes.mockResolvedValue(notes);
  api.fixedNotes.mockResolvedValue(all);
  planApi.plans.mockResolvedValue(plans);
  const user = userEvent.setup();
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  render(<Notebook />);
  await screen.findByRole("navigation");
  return user;
}
const title = () => screen.queryByRole("heading", { level: 1 })?.textContent;
const page = () => within(screen.getByRole("main"));
const button = (name: string | RegExp) => page().getByRole("button", { name });
const tile = (name: string) => within(page().getByRole("heading", { name }).closest("section") as HTMLElement);
const shown = () => document.querySelector(".big-picture img")?.getAttribute("src");

describe("Home", () => {
  it("shows the next note to check, as it looks fixed, and goes to checking", async () => {
    const user = await open([note("Bench", "new"), note("Lamp", "check", { fix: "Dimmed it", fixPicture: "fix.png" }), note("Rain", "check")]);
    expect([title(), shown()]).toEqual(["Lamp", expect.stringContaining("fix.png")]);
    expect(page().getByText("Dimmed it")).toBeTruthy();
    // Without that picture, it's as you saw it.
    fireEvent.error(document.querySelector(".big-picture img") as Element);
    expect(shown()).toContain("picture.png");
    await user.click(button("Check 2 notes"));
    expect(page().getByText("1 of 2")).toBeTruthy();
  });

  it("copies the new notes when there's nothing to check", async () => {
    const user = await open([note("Bench", "new"), note("Rain", "claude", { moved: [{ to: "claude", at: time(1) }] })]);
    expect(title()).toBe("Bench");
    expect(tile("With Claude").getByText("Since yesterday")).toBeTruthy();
    await user.click(button("Copy 1 new for Claude"));
    expect(writeText).toHaveBeenCalledOnce();
    expect(api.givenToClaude).toHaveBeenCalledOnce();
    expect(tile("New").getByRole("status").textContent).toBe("Copied 1. Paste it to Claude.");
  });

  it("doesn't copy the notes of two projects together", async () => {
    const user = await open([note("Bench", "new"), note("Brush", "new", {}, "Paint")]);
    expect(page().queryByRole("button", { name: /^Copy/ })).toBeNull();
    await user.click(page().getAllByRole("button", { name: "See them" })[0] as Element);
    expect([...document.querySelectorAll(".card strong")].map((it) => it.textContent)).toEqual(["Bench", "Brush"]);
  });

  it("goes on with the plan, and to the statistics", async () => {
    const user = await open([note("Lamp", "fixed")], [fixed(1), fixed(20)], [plan({ project: "Lantern", title: "Rain" })]);
    expect(page().getByText("Every note is fixed.")).toBeTruthy();
    await user.click(tile("Last 7 days").getByRole("button", { name: "Statistics" }));
    expect(title()).toBe("Statistics");
    await user.click(screen.getByRole("button", { name: "Home" }));
    await user.click(tile("Test plan").getByRole("button", { name: "Go on" }));
    expect(document.querySelector(".plan")).toBeTruthy();
  });

  it("doesn't go on with a plan you ended", async () => {
    await open([note("Lamp", "fixed")], [], [plan({ project: "Lantern", ended: true })]);
    expect(tile("Test plan").getByText("Everything is tested.")).toBeTruthy();
    expect(tile("Test plan").queryByRole("button", { name: "Go on" })).toBeNull();
  });

  it("says how to start when there are no notes", async () => {
    await open([]);
    expect(title()).toBe("No notes yet");
    expect(screen.getByRole("main").textContent).toContain("Press Alt+Q in an app when you see something wrong");
  });
});

describe("Statistics", () => {
  async function look(notes: Listed[], all: Fixed[]) {
    const user = await open(notes, all);
    await user.click(within(screen.getByRole("navigation")).getByRole("button", { name: "Statistics" }));
    return user;
  }

  it("counts notes you've deleted, over the days you choose", async () => {
    const kept = fixed(2, { at: time(2.5), tries: 3 });
    const user = await look([note("Lamp", "fixed", { at: kept.at })], [fixed(1), kept, fixed(20)]);
    expect(tile("Fixed the first time").getByText("2 of 3")).toBeTruthy();
    await user.click(button("7 days"));
    expect(tile("Fixed the first time").getByText("1 of 2")).toBeTruthy();
    expect(tile("Fixed").getByText("0.7 a day")).toBeTruthy();
    expect(tile("Records").getByText("A note you deleted")).toBeTruthy();
    // The other record is still here, and opens.
    await user.click(tile("Records").getByRole("button", { name: /Lamp/ }));
    expect(title()).toBe("Lamp");
  });

  it("says when there's nothing in those days, and nothing at all", async () => {
    await look([], [fixed(100)]);
    expect(page().getAllByText("None in this time")).toHaveLength(3);
    cleanup();
    await look([], []);
    expect(page().getByText("Nothing fixed yet")).toBeTruthy();
  });

  it("only counts the project you chose", async () => {
    localStorage.setItem("project", "Paint");
    await look([note("Brush", "new", {}, "Paint"), note("Bench", "new")], [fixed(1), fixed(1, { project: "Paint" })]);
    expect(tile("Fixed the first time").getByText("1 of 1")).toBeTruthy();
  });

  it("still shows the notes when the numbers can't be read, and says why", async () => {
    api.notes.mockResolvedValue([note("Bench", "new")]);
    planApi.plans.mockResolvedValue([]);
    api.fixedNotes.mockRejectedValue("The numbers can't be read");
    render(<Notebook />);
    expect((await screen.findByRole("alert")).textContent).toContain("The numbers can't be read");
    expect(title()).toBe("Bench");
  });
});
