import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NoteView } from "./api";
import { NoteBox } from "./NoteBox";

const api = vi.hoisted(() => ({
  noteBox: vi.fn(),
  addAndNote: vi.fn(),
  switchNote: vi.fn(),
  drawOnNote: vi.fn(),
  saveNote: vi.fn(),
  discardNote: vi.fn(),
  onNoteBox: vi.fn(),
}));
vi.mock("./api", () => api);
vi.mock("./planApi", () => ({ plans: async () => [], backToStep: vi.fn() }));

const NOTE: NoteView = {
  number: 1,
  exe: "lantern.exe",
  window: "Lantern",
  project: "Lantern",
  projects: [],
  video: false,
  shortcut: "Alt+Q",
  again: true,
  picture: "data:image/jpeg;base64,",
  pictureSize: [1600, 900],
  strip: ["data:image/jpeg;base64,"],
  seconds: 10,
  problem: "",
  step: "",
  back: false,
  talk: false,
  version: "",
  planShortcut: "Alt+A",
  plan: null,
  checks: null,
  running: [],
};

/** Opens the box again, as pressing the shortcut does. */
let pressed: () => void;

beforeEach(() => {
  for (const command of Object.values(api)) command.mockReset().mockResolvedValue(undefined);
  api.noteBox.mockResolvedValue(NOTE);
  api.onNoteBox.mockImplementation(async (then: () => void) => {
    pressed = then;
    return () => {};
  });
});
afterEach(cleanup);

const field = () => screen.findByLabelText<HTMLTextAreaElement>("What's wrong?");

describe("the note box", () => {
  it("is ready to type in, saves with Enter, and is empty for the next note", async () => {
    render(<NoteBox />);
    const box = await field();
    expect(document.activeElement).toBe(box);
    await userEvent.keyboard("The door{Shift>}{Enter}{/Shift}is stuck{Enter}");
    expect(api.saveNote).toHaveBeenCalledWith("The door\nis stuck", []);
    await waitFor(() => expect(screen.queryByLabelText("What's wrong?")).toBeNull());

    api.noteBox.mockResolvedValue({ ...NOTE, number: 2 });
    pressed();
    expect((await field()).value).toBe("");
  });

  it("keeps what you typed when it can't be saved", async () => {
    api.saveNote.mockRejectedValue("The disk is full");
    render(<NoteBox />);
    await userEvent.type(await field(), "Stuck{Enter}");
    expect((await screen.findByRole("alert")).textContent).toBe("The disk is full");
    expect((await field()).value).toBe("Stuck");
  });

  it("keeps what you typed when the shortcut is pressed again", async () => {
    render(<NoteBox />);
    await userEvent.type(await field(), "Half a no");
    pressed();
    await waitFor(() => expect(api.noteBox.mock.calls.length).toBeGreaterThan(1));
    expect((await field()).value).toBe("Half a no");
  });

  it("starts as an image, and becomes a video when the shortcut is pressed again", async () => {
    render(<NoteBox />);
    await userEvent.type(await field(), "Half a no");
    expect(screen.getByText("Image")).toBeTruthy();
    expect(screen.queryByText(/^Video/)).toBeNull();
    expect(document.querySelector(".strip")).toBeNull();
    api.noteBox.mockResolvedValue({ ...NOTE, video: true });
    pressed();
    await waitFor(() => expect(document.querySelector(".tags")?.textContent).toBe("ImageVideo, 10s"));
    expect(screen.getByText("Image")).toBeTruthy();
    expect(document.querySelector(".strip")).toBeTruthy();
    expect((await field()).value).toBe("Half a no");
    await userEvent.click(screen.getByRole("button", { name: /again for only an image/ }));
    expect(api.switchNote).toHaveBeenCalledOnce();
  });

  it("names the other shortcut when there are two", async () => {
    api.noteBox.mockResolvedValue({ ...NOTE, shortcut: "Alt+W", again: false });
    render(<NoteBox />);
    expect((await screen.findByRole("button", { name: /Alt\+W/ })).textContent).toBe("Alt+W to add a video");
  });

  it("throws the note away with Escape", async () => {
    render(<NoteBox />);
    await userEvent.type(await field(), "Never mind{Escape}");
    expect(api.discardNote).toHaveBeenCalledOnce();
    expect(api.saveNote).not.toHaveBeenCalled();
    expect(screen.queryByLabelText("What's wrong?")).toBeNull();
  });

  it("asks before recording an app that isn't on the list", async () => {
    api.noteBox.mockResolvedValue({ ...NOTE, project: null, picture: "", seconds: 0 });
    api.addAndNote.mockResolvedValue({ ...NOTE, project: "The lantern" });
    render(<NoteBox />);
    await screen.findByText("Record lantern.exe?");
    expect(screen.queryByLabelText("What's wrong?")).toBeNull();
    expect(api.addAndNote).not.toHaveBeenCalled();
    await userEvent.keyboard("The lantern{Enter}");
    expect(api.addAndNote).toHaveBeenCalledWith("The lantern");
    const box = await field();
    expect(document.activeElement).toBe(box);
  });
});
