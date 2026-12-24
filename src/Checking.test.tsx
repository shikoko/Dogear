import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Listed } from "./api";
import { Notebook } from "./Notebook";

const api = vi.hoisted(() => ({
  overview: vi.fn(),
  notes: vi.fn(),
  closeNote: vi.fn(),
  sendBack: vi.fn(),
  checkAgain: vi.fn(),
  onChanged: vi.fn(),
}));
vi.mock("./api", () => api);
vi.mock("@tauri-apps/api/window", () => ({ getCurrentWindow: () => ({ isMaximized: async () => false }) }));
vi.mock("@tauri-apps/api/core", () => ({ convertFileSrc: (path: string) => `asset:${path}` }));

const writeText = vi.fn<(text: string) => Promise<void>>();
/** What's on the disk: the made-up app changes it, as the real one does. */
let disk: Listed[] = [];

function put(id: string, words: Partial<Listed["note"]>) {
  disk = disk.map((it) => (it.id === id ? { ...it, note: { ...it.note, ...words } } : it));
}

function note(id: string, text: string, words: Partial<Listed["note"]> = {}): Listed {
  const about = { app: "a.exe", window: "", at: "", clipSeconds: 0, problem: "", clip: "", frames: [], picture: "picture.png" };
  const fix = { fix: `Fixed ${id}`, fixBranch: "fix/town", fixSteps: ["Pull", "Restart"], fixPicture: "fix.png" };
  const all = { text, status: "check" as const, ...about, ...fix, ...words };
  return { project: "Lantern", id, folder: `C:\\Dogear\\Lantern\\${id}`, unreadable: "", note: all };
}

beforeEach(() => {
  for (const command of Object.values(api)) command.mockReset().mockResolvedValue(undefined);
  const settings = { shortcut: "Alt+Q", seconds: 10, paused: false, apps: [{ exe: "a.exe", project: "Lantern" }] };
  const problems = { recordingProblem: "", settingsProblem: "", shortcutProblem: "" };
  api.overview.mockResolvedValue({ settings, folder: "", recording: null, secondsRange: [3, 30], update: { stage: "idle" }, ...problems });
  api.notes.mockImplementation(async () => disk);
  api.onChanged.mockResolvedValue(() => {});
  api.closeNote.mockImplementation(async ({ id }: Listed) => put(id, { status: "fixed" }));
  api.checkAgain.mockImplementation(async ({ id }: Listed) => put(id, { status: "check", stillWrong: [], fixBranch: "fix/town" }));
  api.sendBack.mockImplementation(async ({ id }: Listed, text: string) =>
    put(id, { status: "claude", fix: "", fixBranch: "", stillWrong: [{ fix: "Tried", fixBranch: "fix/town", text }] }),
  );
  Element.prototype.scrollIntoView = vi.fn();
  writeText.mockReset().mockResolvedValue(undefined);
});
afterEach(cleanup);

async function check(...notes: Listed[]) {
  disk = notes;
  const user = userEvent.setup();
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  render(<Notebook />);
  await user.click(within(await screen.findByRole("navigation", { name: "Notebook" })).getByRole("button", { name: /^Check this/ }));
  return user;
}
const title = () => screen.queryByRole("heading", { level: 1 })?.textContent;
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const three = () => [note("1", "Bench"), note("2", "Rain", { fixBranch: "", fixSteps: [], fixPicture: "" }), note("3", "Light")];

describe("checking notes", () => {
  it("shows one note, its branch and what to do first", async () => {
    await check(...three());
    expect(title()).toBe("Bench");
    expect(screen.getByText("Fixed 1")).toBeTruthy();
    expect(screen.getByText("1 of 3")).toBeTruthy();
    expect(screen.getAllByRole("listitem").map((it) => it.textContent)).toEqual(["First", "Pull", "Restart"]);
    expect(screen.getByAltText("Claude's picture of it fixed").getAttribute("src")).toContain("fix.png");
  });

  it("goes through a branch before the next one, and says when there's nothing left", async () => {
    await check(...three());
    for (const next of ["Light", "Rain", undefined]) {
      fireEvent.click(button("Fixed"), { detail: 1 });
      await vi.waitFor(() => expect(title()).toBe(next));
    }
    expect(api.closeNote.mock.calls.map(([it]) => (it as Listed).id)).toEqual(["1", "3", "2"]);
    expect(screen.getByText("That was the last one")).toBeTruthy();
  });

  it("doesn't close the next note too on a double click", async () => {
    const user = await check(...three());
    await user.dblClick(button("Fixed"));
    expect(api.closeNote).toHaveBeenCalledOnce();
  });

  it("undoes Fixed, and goes back to that note", async () => {
    const user = await check(...three());
    await user.click(button("Fixed"));
    expect(title()).toBe("Light");
    await user.click(button("Undo"));
    expect(api.checkAgain.mock.calls[0]?.[0]).toMatchObject({ id: "1" });
    expect(title()).toBe("Bench");
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  });

  it("sends notes back one by one, then copies them together", async () => {
    const user = await check(...three());
    for (const next of ["Light", "Rain"]) {
      await user.click(button("Still wrong"));
      await user.keyboard("No{Enter}");
      await vi.waitFor(() => expect(title()).toBe(next));
    }
    await user.click(button("Copy all 2"));
    expect(writeText.mock.calls.at(-1)?.[0]).toMatch(/1\. "Bench"[^]*2\. "Light"/);
    expect(screen.getByText("Copied 2 notes. Paste them to Claude.")).toBeTruthy();
  });

  it("stays on the note you're looking at when Claude finishes another", async () => {
    await check(note("1", "Bench"));
    disk = [note("9", "Newer"), ...disk];
    (api.onChanged.mock.calls[0]?.[0] as () => void)();
    await screen.findByText("2 of 2");
    expect(title()).toBe("Bench");
  });

  it("says when there's no After picture, or it can't be shown", async () => {
    const user = await check(...three());
    fireEvent.error(screen.getByAltText("Claude's picture of it fixed"));
    expect(screen.getByRole("alert").textContent).toContain("fix.png in the note's folder can't be shown");
    await user.click(button("Rain"));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText("No After picture")).toBeTruthy();
    expect(screen.getAllByText("No branch given")).toHaveLength(2);
  });

  it("plays both videos together, once both can", async () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    const user = await check(note("1", "Walk", { clip: "clip.mp4", clipSeconds: 10, fixVideo: "fix.mp4", fixPicture: "" }));
    await user.click(button("Play both videos"));
    const [yours, claudes] = [screen.getByLabelText("Your video"), screen.getByLabelText("Claude's video of it fixed")];
    const ready = (video: HTMLElement) => {
      Object.defineProperty(video, "readyState", { value: 4 });
      fireEvent.canPlay(video);
    };
    ready(yours);
    expect(play).not.toHaveBeenCalled();
    ready(claudes);
    expect(play.mock.contexts).toEqual([yours, claudes]);
    // The other one plays on if a video can't be played.
    fireEvent.error(claudes);
    expect(screen.getByRole("alert").textContent).toContain("fix.mp4");
    expect(screen.getByLabelText("Your video")).toBe(yours);
    play.mockRestore();
  });

  it("says why there's no After video", async () => {
    const video = { clip: "clip.mp4", clipSeconds: 10, fixPicture: "" };
    const user = await check(
      note("1", "Old", video),
      note("2", "Silent", { ...video, askedForVideo: true }),
      note("3", "Night", { ...video, askedForVideo: true, whyNoAfter: "It only happens at night." }),
    );
    expect(screen.getByText("No After video", { exact: false }).textContent).toContain("before Dogear asked for a video");
    await user.click(button("Silent"));
    expect(screen.getByText("Claude didn't say why.")).toBeTruthy();
    await user.click(button("Night"));
    expect(screen.getByText("It only happens at night.")).toBeTruthy();
  });

  it("shows one picture larger, and both again", async () => {
    const user = await check(...three());
    await user.click(screen.getByAltText("Claude's picture of it fixed"));
    expect(screen.queryByAltText("The window when you made this note")).toBeNull();
    await user.click(screen.getByAltText("Claude's picture of it fixed"));
    expect(screen.getByAltText("The window when you made this note")).toBeTruthy();
  });

  it("goes through the notes with arrows, and answers with F, W and Ctrl+Z", async () => {
    const user = await check(...three());
    expect((button("Previous note") as HTMLButtonElement).disabled).toBe(true);
    await user.click(button("Next note"));
    expect(title()).toBe("Light");
    await user.keyboard("{ArrowRight}{ArrowRight}");
    expect(title()).toBe("Rain");
    await user.keyboard("{ArrowLeft}");
    expect(title()).toBe("Light");
    await user.keyboard("f");
    await vi.waitFor(() => expect(title()).toBe("Rain"));
    expect(screen.getByText("2 of 2")).toBeTruthy();
    await user.keyboard("{Control>}z{/Control}");
    await vi.waitFor(() => expect(title()).toBe("Light"));
  });

  it("leaves the keys alone while you type what's still wrong", async () => {
    const user = await check(...three());
    await user.keyboard("w");
    const box = screen.getByRole("textbox") as HTMLTextAreaElement;
    expect(box.value).toBe("");
    await user.keyboard("f w {ArrowLeft}{Control>}z{/Control}");
    expect([title(), api.closeNote.mock.calls.length]).toEqual(["Bench", 0]);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("textbox")).toBeNull();
    await user.keyboard("wNo{Control>}{Enter}{/Control}");
    await vi.waitFor(() => expect(title()).toBe("Light"));
    expect(api.sendBack.mock.calls[0]?.[1]).toBe("No");
  });

  it("plays with Space, whatever you clicked last, and answers once for a key held down", async () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    const user = await check(note("1", "Walk", { clip: "clip.mp4", clipSeconds: 10 }), note("2", "Run"));
    button("Fixed").focus();
    await user.keyboard(" ");
    expect(screen.getByLabelText("Your video")).toBeTruthy();
    expect(api.closeNote).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: "f", repeat: true });
    expect(api.closeNote).not.toHaveBeenCalled();
    play.mockRestore();
  });

  it("doesn't pass the arrows on to a video you clicked", async () => {
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    const user = await check(note("1", "Walk", { clip: "clip.mp4", clipSeconds: 10 }));
    await user.click(button("Play the video"));
    const video = screen.getByLabelText("Your video");
    const seek = vi.fn();
    video.addEventListener("keydown", seek);
    fireEvent.keyDown(video, { key: "ArrowLeft" });
    fireEvent.keyDown(video, { key: "ArrowRight" });
    expect(seek).not.toHaveBeenCalled();
  });

  it("says when there's nothing to check", async () => {
    await check(note("1", "Bench", { status: "new" }));
    expect(screen.getByText("Nothing to check")).toBeTruthy();
  });
});
