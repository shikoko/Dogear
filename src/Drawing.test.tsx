import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Listed, NoteView } from "./api";
import { NoteBox } from "./NoteBox";
import { BeforeAfter } from "./BeforeAfter";
import { Pictures } from "./Pictures";

const api = vi.hoisted(() => ({
  noteBox: vi.fn(),
  switchNote: vi.fn(),
  drawOnNote: vi.fn(),
  saveNote: vi.fn(),
  discardNote: vi.fn(),
  onNoteBox: vi.fn(),
}));
vi.mock("./api", () => api);
vi.mock("./planApi", () => ({ plans: async () => [], backToStep: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => ({ convertFileSrc: (path: string) => `asset:${path}` }));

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
  pictureSize: [1600, 800],
  strip: [],
  seconds: 0,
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

beforeEach(() => {
  for (const command of Object.values(api)) command.mockReset().mockResolvedValue(undefined);
  api.noteBox.mockResolvedValue(NOTE);
  api.onNoteBox.mockResolvedValue(() => {});
  Element.prototype.setPointerCapture = vi.fn();
  // The large picture, on the screen.
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 800, 400));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function openLarge(typed = "") {
  render(<NoteBox />);
  const box = await screen.findByLabelText<HTMLTextAreaElement>("What's wrong?");
  if (typed) await userEvent.type(box, typed);
  await userEvent.click(screen.getByRole("button", { name: "Draw on the picture" }));
  await screen.findByTestId("canvas");
  await waitFor(() => expect(document.querySelector(".note.resizing")).toBeNull());
  return box;
}

function drag(from: [number, number], to: [number, number]) {
  const canvas = screen.getByTestId("canvas");
  const at = ([clientX, clientY]: [number, number]) => ({ clientX, clientY, button: 0, pointerId: 1 });
  fireEvent.pointerDown(canvas, at(from));
  fireEvent.pointerMove(canvas, at(to));
  fireEvent.pointerUp(canvas, at(to));
}
const drawn = () => document.querySelectorAll(".marks g").length;

describe("drawing on the picture", () => {
  it("saves a circle and an arrow with what you typed, which stays ready to type in", async () => {
    const box = await openLarge("Move ");
    expect(api.drawOnNote).toHaveBeenCalledWith(true);
    expect(screen.getByLabelText("What's wrong?")).toBe(box);
    drag([80, 40], [160, 120]);
    await userEvent.click(screen.getByRole("button", { name: "Arrow" }));
    drag([200, 100], [900, 100]);
    expect(document.activeElement).toBe(box);
    await userEvent.keyboard("it{Enter}");
    expect(api.saveNote).toHaveBeenCalledWith("Move it", [
      { shape: "circle", from: [0.1, 0.1], to: [0.2, 0.3] },
      // It stops at the picture's edge.
      { shape: "arrow", from: [0.25, 0.25], to: [1, 0.25] },
    ]);
  });

  it("is hidden while the window grows, and shows once the page has the new size", async () => {
    let grown = () => {};
    const resizing = () => document.querySelector(".note.resizing");
    let hidden = false;
    api.drawOnNote.mockImplementation(() => {
      hidden = resizing() !== null;
      return new Promise<void>((resolve) => (grown = resolve));
    });
    render(<NoteBox />);
    const box = await screen.findByLabelText("What's wrong?");
    await userEvent.click(screen.getByRole("button", { name: "Draw on the picture" }));
    await waitFor(() => expect(api.drawOnNote).toHaveBeenCalledWith(true));
    expect(hidden).toBe(true);
    expect(screen.queryByTestId("canvas")).toBeNull();
    grown();
    fireEvent(window, new Event("resize"));
    // Laid out first, and shown after that.
    await screen.findByTestId("canvas");
    await waitFor(() => expect(resizing()).toBeNull());
    expect(document.activeElement).toBe(box);
  });

  it("doesn't take a click for a drawing", async () => {
    await openLarge();
    drag([80, 40], [82, 41]);
    expect(drawn()).toBe(0);
  });

  it("goes back to the small box with Escape, and keeps the drawing and the words", async () => {
    await openLarge("Here");
    drag([80, 40], [160, 120]);
    let hidden = false;
    api.drawOnNote.mockImplementation(async () => {
      hidden = document.querySelector(".note.large.resizing") !== null;
    });
    // The second one comes while the window is still changing.
    await userEvent.keyboard("{Escape}{Escape}");
    await waitFor(() => expect(screen.queryByTestId("canvas")).toBeNull());
    expect(api.drawOnNote).toHaveBeenLastCalledWith(false);
    expect(hidden).toBe(true);
    await waitFor(() => expect(document.querySelector(".note.resizing")).toBeNull());
    expect(api.discardNote).not.toHaveBeenCalled();
    expect(drawn()).toBe(1);
    expect(screen.getByLabelText<HTMLTextAreaElement>("What's wrong?").value).toBe("Here");
  });

  it("doesn't throw the note away when Escape is pressed twice, until half a second later", async () => {
    await openLarge("Here");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(document.querySelector(".note.large, .note.resizing")).toBeNull());
    await userEvent.keyboard("{Escape}");
    expect(api.discardNote).not.toHaveBeenCalled();
    const now = performance.now();
    vi.spyOn(performance, "now").mockReturnValue(now + 600);
    await userEvent.keyboard("{Escape}");
    expect(api.discardNote).toHaveBeenCalledOnce();
  });

  it("doesn't throw the note away while Escape is held down", async () => {
    render(<NoteBox />);
    const box = await screen.findByLabelText("What's wrong?");
    fireEvent.keyDown(box, { key: "Escape", repeat: true });
    expect(api.discardNote).not.toHaveBeenCalled();
    fireEvent.keyDown(box, { key: "Escape" });
    expect(api.discardNote).toHaveBeenCalledOnce();
  });

  it("takes back what you did last with Ctrl+Z: the drawing, unless you've typed since", async () => {
    await openLarge("Here");
    drag([80, 40], [160, 120]);
    drag([280, 40], [360, 120]);
    await userEvent.keyboard("{Control>}z{/Control}");
    expect(drawn()).toBe(1);
    await userEvent.keyboard(" it is{Control>}z{/Control}");
    expect(drawn()).toBe(1);
    await userEvent.click(screen.getByRole("button", { name: /Undo/ }));
    expect(drawn()).toBe(0);
  });
});

describe("a picture you drew on", () => {
  const note = { picture: "picture.png", markedPicture: "marked.png", clip: "", frames: [], fixPicture: "" };
  const listed = { folder: "/n", note } as unknown as Listed;
  const shown = () => screen.getByAltText<HTMLImageElement>("The window when you made this note").src;

  it.each([
    ["the open note", () => <Pictures listed={listed} />],
    ["Before and After", () => <BeforeAfter listed={listed} />],
  ])("shows the drawing in %s, and the clean picture if you ask", async (_, show) => {
    render(show());
    expect(shown()).toContain("marked.png");
    await userEvent.click(screen.getByRole("button", { name: "Hide drawing" }));
    expect(shown()).toContain("picture.png");
    await userEvent.click(screen.getByRole("button", { name: "Show drawing" }));
    expect(shown()).toContain("marked.png");
  });
});
