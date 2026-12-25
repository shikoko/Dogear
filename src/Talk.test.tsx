import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NoteView } from "./api";
import { NoteBox } from "./NoteBox";
import type { Told } from "./speechApi";

const api = vi.hoisted(() => ({
  noteBox: vi.fn(),
  switchNote: vi.fn(),
  drawOnNote: vi.fn(),
  saveNote: vi.fn(),
  discardNote: vi.fn(),
  onNoteBox: async () => () => {},
}));
vi.mock("./api", () => api);
vi.mock("./planApi", () => ({ plans: async () => [], backToStep: vi.fn() }));
const speech = vi.hoisted(() => ({ listenToMe: vi.fn(), writeItDown: vi.fn(), forgetIt: vi.fn(), onTalk: vi.fn() }));
vi.mock("./speechApi", () => speech);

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
  strip: [],
  seconds: 10,
  problem: "",
  step: "",
  back: false,
  talk: true,
  version: "",
  planShortcut: "Alt+A",
  plan: null,
  checks: null,
  running: [],
};

let tell: (told: Told) => void;
/** What `performance.now()` says, to hold a key for a while in no time. */
let clock = 0;
/** One person at the keys, or a key that's held down would be forgotten. */
let user = userEvent.setup();

beforeEach(() => {
  user = userEvent.setup();
  for (const command of [...Object.values(api), ...Object.values(speech)]) {
    if (vi.isMockFunction(command)) command.mockReset().mockResolvedValue(undefined);
  }
  api.noteBox.mockResolvedValue(NOTE);
  speech.onTalk.mockImplementation(async (then: (told: Told) => void) => {
    tell = then;
    return () => {};
  });
  vi.spyOn(performance, "now").mockImplementation(() => clock);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const field = () => screen.getByLabelText<HTMLTextAreaElement>("What's wrong?");
const foot = () => document.querySelector("footer")?.textContent;
const number = () => speech.listenToMe.mock.lastCall?.[0] as number;
/** What the program that listens tells about this talk. */
const told = (what: { told: string } & Record<string, unknown>) => act(async () => tell({ number: number(), ...what } as Told));

async function open(note: Partial<NoteView> = {}) {
  api.noteBox.mockResolvedValue({ ...NOTE, ...note });
  render(<NoteBox />);
  await screen.findByLabelText("What's wrong?");
}
const hold = async () => {
  await user.keyboard("{Tab>}");
  clock += 1000;
};
const letGo = () => user.keyboard("{/Tab}");

describe("talking to the note box", () => {
  it("writes down what you say while you hold Tab", async () => {
    await open();
    expect(screen.getByRole("button", { name: "Hold Tab to talk" })).toBeTruthy();
    await user.keyboard("{Tab>3}");
    clock += 1000;
    expect(speech.listenToMe).toHaveBeenCalledOnce();
    await told({ told: "listening", microphone: "Headset" });
    expect(field().placeholder).toBe("Listening…");
    expect(foot()).toBe("Let go of Tab to write it downEsc Never mind");
    const lit = () => screen.getByRole("img", { name: "Listening" }).querySelectorAll(".lit:not(.half)").length;
    expect(lit()).toBe(0);
    await told({ told: "loud", loud: 0.9 });
    await told({ told: "loud", loud: 0.3 });
    expect(lit()).toBe(7 + 3);
    expect(speech.writeItDown).not.toHaveBeenCalled();
    await letGo();
    expect(speech.writeItDown).toHaveBeenCalledOnce();
    expect(field().placeholder).toBe("Writing it down…");
    await told({ told: "said", text: "The lamp flickers." });
    expect(field().value).toBe("The lamp flickers.");
    expect(document.activeElement).toBe(field());
    expect(api.saveNote).not.toHaveBeenCalled();
    await user.keyboard("{Enter}");
    expect(api.saveNote).toHaveBeenCalledWith("The lamp flickers.", []);
  });

  it("puts the words where the caret is", async () => {
    await open();
    await user.type(field(), "Near the well, it rains.");
    field().setSelectionRange(14, 14);
    await hold();
    await letGo();
    expect(screen.getByRole("status").textContent).toContain("Writing it down…");
    await told({ told: "said", text: "The lamp flickers." });
    expect(field().value).toBe("Near the well, The lamp flickers. it rains.");
  });

  it("saves with Enter once the words are there", async () => {
    await open();
    await hold();
    await user.keyboard("{Enter}");
    expect(speech.writeItDown).toHaveBeenCalledOnce();
    expect(api.saveNote).not.toHaveBeenCalled();
    await letGo();
    await told({ told: "said", text: "The lamp flickers." });
    expect(api.saveNote).toHaveBeenCalledWith("The lamp flickers.", []);
  });

  it("forgets what you said with Escape, and keeps the note", async () => {
    await open();
    await user.type(field(), "The door");
    await hold();
    const before = number();
    await user.keyboard("{Escape}{/Tab}");
    expect(speech.forgetIt).toHaveBeenCalledOnce();
    expect(speech.writeItDown).not.toHaveBeenCalled();
    expect(api.discardNote).not.toHaveBeenCalled();
    // It was too late to stop it.
    await act(async () => tell({ told: "said", number: before, text: "Never mind." }));
    expect(field().value).toBe("The door");
    await user.keyboard("{Escape}");
    expect(api.discardNote).toHaveBeenCalledOnce();
  });

  it("says to hold it when you only press it", async () => {
    await open();
    await user.keyboard("{Tab}");
    expect(speech.forgetIt).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: "Hold Tab while you talk" })).toBeTruthy();
    expect(document.activeElement).toBe(field());
  });

  it("says why there are no words", async () => {
    await open();
    await hold();
    await told({ told: "listening", microphone: "Headset" });
    await letGo();
    await told({ told: "said", text: "" });
    expect(screen.getByRole("alert").textContent).toBe("No words were heard through Headset.");
    await hold();
    expect(screen.queryByRole("alert")).toBeNull();
    await told({ told: "problem", problem: "The microphone is gone." });
    expect(screen.getByRole("alert").textContent).toBe("The microphone is gone.");
    await letGo();
    speech.listenToMe.mockRejectedValueOnce("It didn't start.");
    await hold();
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("It didn't start."));
    expect(speech.writeItDown).toHaveBeenCalledOnce();
  });

  it("listens while you hold the mouse on it, and stops when you leave the window", async () => {
    await open();
    const press = () => fireEvent.pointerDown(screen.getByRole("button", { name: /to talk/ }), { button: 0 });
    press();
    clock += 1000;
    expect(foot()).toContain("Let go to write it down");
    fireEvent.pointerUp(document.body);
    await waitFor(() => expect(speech.writeItDown).toHaveBeenCalledOnce());
    await told({ told: "said", text: "One." });
    press();
    clock += 1000;
    fireEvent.blur(window);
    await waitFor(() => expect(speech.writeItDown).toHaveBeenCalledTimes(2));
    // It's closed before the words are there.
    cleanup();
    expect(speech.forgetIt).toHaveBeenCalledOnce();
  });

  it("leaves Tab alone until it's turned on, and with other keys", async () => {
    await open({ talk: false });
    expect(screen.queryByText(/to talk/)).toBeNull();
    await user.keyboard("{Tab}");
    expect(document.activeElement).not.toBe(field());
    cleanup();
    await open();
    await user.keyboard("{Shift>}{Tab}{/Shift}{Tab}");
    expect(speech.listenToMe).not.toHaveBeenCalled();
  });
});
