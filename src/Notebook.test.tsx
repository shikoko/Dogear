import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Listed } from "./api";
import { Notebook } from "./Notebook";

const api = vi.hoisted(() => ({
  overview: vi.fn(),
  notes: vi.fn(),
  fixedNotes: vi.fn(),
  appPicture: vi.fn(),
  givenToClaude: vi.fn(),
  closeNote: vi.fn(),
  sendBack: vi.fn(),
  deleteNote: vi.fn(),
  openNoteFolder: vi.fn(),
  onChanged: vi.fn(),
}));
vi.mock("./api", () => api);
vi.mock("./cloudApi", () => ({ cloudCopy: () => new Promise(() => {}), onCloudCopy: async () => () => {} }));
vi.mock("./planApi", () => ({ plans: async () => [], backToStep: vi.fn() }));
vi.mock("@tauri-apps/api/window", () => ({ getCurrentWindow: () => ({ isMaximized: async () => false }) }));
vi.mock("@tauri-apps/api/core", () => ({ convertFileSrc: (path: string) => `asset:${path}` }));

function note(id: string, words: Partial<Listed["note"]>, rest: Partial<Listed> = {}): Listed {
  const files = { picture: "picture.png", clip: "clip.mp4", frames: ["frames/01-9.6s-before.jpg", "frames/02-0.0s-before.jpg"] };
  const empty = { text: "", status: "new" as const, fix: "", app: "a.exe", window: "", at: "", clipSeconds: 10, problem: "" };
  return { project: "Lantern", id, folder: `C:\\Dogear\\Lantern\\${id}`, unreadable: "", note: { ...empty, ...files, ...words }, ...rest };
}

const NEW = note("1", { text: "The bench blocks the door" });
const CHECK = note("2", { text: "The lamp is too bright", status: "check", fix: "Dimmed the lamp" }, { project: "Garden" });

const writeText = vi.fn<(text: string) => Promise<void>>();

beforeEach(() => {
  for (const command of Object.values(api)) command.mockReset().mockResolvedValue(undefined);
  const settings = { shortcut: "Alt+Q", seconds: 10, paused: false, apps: [{ exe: "a.exe", project: "Lantern" }], names: {} };
  const problems = { recordingProblem: "", settingsProblem: "", shortcutProblem: "" };
  api.overview.mockResolvedValue({ settings, folder: "", recording: null, waitingFor: null, secondsRange: [3, 30], running: [], update: { stage: "idle" }, ...problems });
  api.fixedNotes.mockResolvedValue([]);
  api.onChanged.mockResolvedValue(() => {});
  localStorage.clear();
  // As in newer browsers, which return a promise.
  Element.prototype.scrollIntoView = vi.fn(async () => {});
  writeText.mockReset().mockResolvedValue(undefined);
});
afterEach(cleanup);

async function open(...notes: Listed[]) {
  api.notes.mockResolvedValue(notes);
  const user = userEvent.setup();
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  render(<Notebook />);
  await user.click(await screen.findByRole("button", { name: /^All \d/ }));
  return user;
}
const title = () => screen.getByRole("heading", { level: 1 }).textContent;
const button = (name: string | RegExp) => screen.getByRole("button", { name });

describe("the notebook", () => {
  it("opens what needs you first, and shows what Claude changed", async () => {
    await open(NEW, CHECK);
    expect(title()).toBe("The lamp is too bright");
    expect(screen.getByText("Dimmed the lamp")).toBeTruthy();
  });

  it("shows one project's notes", async () => {
    const user = await open(NEW, CHECK);
    await user.click(button("All projects"));
    await user.click(within(screen.getByRole("navigation")).getByRole("button", { name: /^Lantern/ }));
    expect(title()).toBe("The bench blocks the door");
    expect(screen.queryByText("The lamp is too bright")).toBeNull();
  });

  it("says where a note was made, and copies the position", async () => {
    const place = { level: "Town", position: { x: 1204.5, y: -310, z: 92.1 } };
    const user = await open(note("1", { text: "Too dark", window: "Lantern (64-bit)", branch: "develop", place }));
    const details = within(screen.getByRole("main"));
    expect(details.getAllByRole("term").map((it) => it.textContent)).toEqual(["App", "Branch", "Level", "Position"]);
    expect(details.getByTitle("Lantern (64-bit)").textContent).toBe("Lantern");
    await user.click(button("Copy the position"));
    expect(writeText).toHaveBeenCalledWith("1205 -310 92");
    expect(button("Copied")).toBeTruthy();
  });

  it("copies a note, then moves it to Claude", async () => {
    const user = await open(NEW);
    await user.click(button("Copy for Claude"));
    expect(writeText.mock.calls[0]?.[0]).toContain("C:\\Dogear\\Lantern\\1\\note.md");
    expect(writeText.mock.calls[0]?.[0]).toContain("The bench blocks the door");
    expect(api.givenToClaude).toHaveBeenCalledWith(NEW);
  });

  it("copies all the new notes together", async () => {
    const other = note("6", { text: "The lamp hums" });
    const user = await open(NEW, other, CHECK);
    api.notes.mockResolvedValue([CHECK]);
    await user.click(button("Copy 2 new for Claude"));
    expect(writeText).toHaveBeenCalledOnce();
    expect(writeText.mock.calls[0]?.[0]).toMatch(/1\. "The bench blocks the door"[^]*2\. "The lamp hums"/);
    await screen.findByText("Copied 2 notes from Lantern. Paste them to Claude.");
    expect(api.givenToClaude.mock.calls).toEqual([[NEW], [other]]);
  });

  it("copies each project's new notes on their own", async () => {
    const weeds = note("7", { text: "Too many weeds" }, { project: "Garden" });
    const user = await open(NEW, weeds, note("3", {}, { unreadable: "note.json is broken" }));
    expect(button("Copy 1 new from Garden")).toBeTruthy();
    api.notes.mockResolvedValue([weeds]);
    await user.click(button("Copy 1 new from Lantern"));
    expect(api.givenToClaude.mock.calls).toEqual([[NEW]]);
    await screen.findByText("Copied 1 note from Lantern. Paste it to Claude before you copy more.");
  });

  it("still says what was copied when that was all there was to show", async () => {
    const user = await open(NEW, CHECK);
    await user.click(within(screen.getByRole("navigation")).getByRole("button", { name: /^New/ }));
    api.notes.mockResolvedValue([{ ...NEW, note: { ...NEW.note, status: "claude" } }, CHECK]);
    await user.click(button("Copy 1 new for Claude"));
    await screen.findByText("It's from Lantern. Paste it to Claude.");
    expect(title()).toBe("Copied 1 note");
    await user.click(within(screen.getByRole("navigation")).getByRole("button", { name: /^All \d/ }));
    expect(screen.queryByText(/^Copied 1 note/)).toBeNull();
  });

  it("says which branch a fix is on", async () => {
    await open(note("8", { text: "Dark", status: "check", fix: "Added a lamp", fixBranch: "fix/lamp" }));
    expect(screen.getByText("fix/lamp")).toBeTruthy();
  });

  it("shows Claude's picture of the fix beside yours, and either one large", async () => {
    const user = await open(note("9", { text: "Dark", status: "check", fix: "Added a lamp", fixPicture: "fix.png" }, { fixStamp: 7 }));
    const yours = () => screen.queryByAltText("The window when you made this note");
    const claudes = () => screen.queryByAltText("Claude's picture of it fixed");
    expect([yours()?.getAttribute("src"), claudes()?.getAttribute("src")]).toEqual([
      "asset:C:\\Dogear\\Lantern\\9\\picture.png",
      "asset:C:\\Dogear\\Lantern\\9\\fix.png?v=7",
    ]);
    await user.click(claudes() as HTMLElement);
    expect([yours(), claudes()?.getAttribute("src")]).toEqual([null, "asset:C:\\Dogear\\Lantern\\9\\fix.png?v=7"]);
    await user.click(button("Before and after"));
    fireEvent.error(claudes() as HTMLElement);
    expect(claudes()).toBeNull();
    expect(yours()).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toContain("fix.png in the note's folder can't be shown");
  });

  it("leaves a note where it is if it couldn't be copied", async () => {
    writeText.mockRejectedValue(new Error("no"));
    document.execCommand = () => false;
    const user = await open(NEW);
    await user.click(button("Copy for Claude"));
    expect((await screen.findByRole("alert")).textContent).toContain("couldn't be copied");
    expect(api.givenToClaude).not.toHaveBeenCalled();
  });

  it("closes a note once you say it's fixed", async () => {
    const user = await open(CHECK);
    await user.click(button("Fixed"));
    expect(api.closeNote).toHaveBeenCalledWith(CHECK);
  });

  it("sends a note back with what's still wrong", async () => {
    const user = await open(CHECK);
    await user.click(button("Still wrong"));
    await user.keyboard("Now it's off{Enter}");
    await waitFor(() => expect(api.sendBack).toHaveBeenCalledWith(CHECK, "Now it's off"));
    expect(writeText).toHaveBeenCalled();
  });

  it("lets you change your mind about what's still wrong", async () => {
    const user = await open(CHECK);
    await user.click(button("Still wrong"));
    await user.click(button("Cancel"));
    expect(button("Still wrong")).toBeTruthy();
  });

  it("plays the clip, and shows a frame from it", async () => {
    const user = await open(NEW);
    await user.click(button("Play the video"));
    expect(document.querySelector("video")?.getAttribute("src")).toBe("asset:C:\\Dogear\\Lantern\\1\\clip.mp4");
    await user.click(button("9.6 seconds before"));
    expect(document.querySelector("video")).toBeNull();
    expect(screen.getByAltText("The window when you made this note").getAttribute("src")).toContain("01-9.6s-before.jpg");
  });

  it("tags a note with what it has", async () => {
    const nothing = { picture: "", clip: "", frames: [], clipSeconds: 0 };
    await open(NEW, note("4", { ...nothing, text: "Too dark", picture: "picture.png" }), note("5", { ...nothing, text: "No sound" }));
    const has = (name: RegExp) => within(button(name)).queryAllByRole("img").map((it) => it.getAttribute("aria-label"));
    expect(has(/The bench blocks the door/)).toEqual(["Image", "Video"]);
    expect(has(/Too dark/)).toEqual(["Image"]);
    expect(has(/No sound/)).toEqual([]);
    expect(document.querySelector(".open .tags")?.textContent).toBe("ImageVideo, 10s");
  });

  it("says why a note can't be read, and doesn't offer to copy it", async () => {
    await open(note("3", { picture: "", clip: "", frames: [] }, { unreadable: "note.json is broken" }));
    expect(screen.getByRole("alert").textContent).toBe("note.json is broken");
    expect(screen.queryByRole("button", { name: "Copy for Claude" })).toBeNull();
  });

  it("says how to make the first note", async () => {
    await open();
    expect(title()).toBe("No notes yet");
    expect(screen.getByRole("main").textContent).toContain("Press Alt+Q in an app when you see something wrong");
  });

  it("says how long a fixed note is kept, and not that nothing was fixed once it's deleted", async () => {
    const fixedAt = new Date(Date.now() - 86_400_000).toISOString();
    api.fixedNotes.mockResolvedValue([{ project: "Lantern", at: fixedAt, fixedAt, tries: 1, moved: [] }]);
    await open(note("4", { text: "No sound", status: "fixed", fixedAt }));
    expect(screen.getByText(/^A note goes to the Recycle Bin 30 days after you mark it fixed/)).toBeTruthy();
    expect(screen.getByText(/^Until \d+ [A-Z][a-z]+|^Until [A-Z][a-z]+ \d+/)).toBeTruthy();
    cleanup();
    const user = await open();
    expect(title()).toBe("No notes now");
    await user.click(within(screen.getByRole("navigation")).getByRole("button", { name: /^Fixed/ }));
    expect(title()).toBe("Nothing fixed lately");
  });

  it("says why there's nothing in a group, and what to do", async () => {
    const user = await open(NEW);
    const go = (name: RegExp) => user.click(within(screen.getByRole("navigation")).getByRole("button", { name }));
    await go(/^Fixed/);
    expect(title()).toBe("Nothing fixed yet");
    await go(/^Check this/);
    expect(screen.getByText("Notes come here once Claude has fixed them.")).toBeTruthy();
    await go(/^With Claude/);
    expect(title()).toBe("Claude has no notes");
    const given = { ...NEW, note: { ...NEW.note, status: "claude" as const } };
    api.notes.mockResolvedValue([given]);
    await user.click(button("Copy 1 new for Claude"));
    await waitFor(() => expect(title()).toBe("The bench blocks the door"));
    expect(api.givenToClaude).toHaveBeenCalledWith(NEW);
    await go(/^New/);
    expect(title()).toBe("No new notes");
  });

  it("goes from an empty Check this to what Claude has", async () => {
    const user = await open(note("1", { text: "Too dark", status: "claude" }));
    await user.click(within(screen.getByRole("navigation")).getByRole("button", { name: /^Check this/ }));
    expect(screen.getByText("Claude has 1 note. It comes here once Claude has fixed it.")).toBeTruthy();
    await user.click(button("See what Claude has"));
    expect(title()).toBe("Too dark");
  });

  it("reads the notes again when something changed", async () => {
    await open(NEW);
    api.notes.mockResolvedValue([NEW, CHECK]);
    const changed = api.onChanged.mock.calls[0]?.[0] as () => void;
    changed();
    await screen.findByText("Dimmed the lamp");
    fireEvent.click(button(/The bench blocks the door/));
    expect(title()).toBe("The bench blocks the door");
  });
});
