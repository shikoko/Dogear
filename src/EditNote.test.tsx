import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Listed } from "./api";
import { OpenNote } from "./OpenNote";

const api = vi.hoisted(() => ({ editNote: vi.fn(), addToNote: vi.fn(), editAdded: vi.fn(), givenToClaude: vi.fn() }));
vi.mock("./api", () => api);
vi.mock("@tauri-apps/api/core", () => ({ convertFileSrc: (path: string) => `asset:${path}` }));

const writeText = vi.fn<(text: string) => Promise<void>>();

function note(words: Partial<Listed["note"]> = {}): Listed {
  const empty = { fix: "", app: "a.exe", window: "", at: "", clipSeconds: 0, problem: "", clip: "", frames: [], picture: "" };
  const all = { text: "The bench blocks the door", status: "new" as const, ...empty, ...words };
  return { project: "Lantern", id: "1", folder: "C:\\Dogear\\Lantern\\1", unreadable: "", note: all };
}
const ADDED = [{ text: "Only after loading", at: "2026-12-20T10:00:00Z" }];

beforeEach(() => {
  for (const command of Object.values(api)) command.mockReset().mockResolvedValue(undefined);
  Element.prototype.scrollIntoView = vi.fn();
  writeText.mockReset().mockResolvedValue(undefined);
});
afterEach(cleanup);

/** `works` is whether the app can save it. */
function open(listed: Listed, works = true) {
  const user = userEvent.setup();
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  const change = vi.fn((asked: Promise<void>) => asked.then(() => works));
  const page = (it: Listed) => <OpenNote listed={it} parts={[]} change={change} running={[]} />;
  const { rerender } = render(page(listed));
  return { user, change, now: (it: Listed) => rerender(page(it)) };
}
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const missing = (name: string | RegExp) => expect(screen.queryByRole("button", { name })).toBeNull();
const box = () => screen.getByRole<HTMLTextAreaElement>("textbox");

describe("changing a note", () => {
  it("changes what you said, from where it ends", async () => {
    const { user } = open(note());
    await user.click(button("Change what you said"));
    expect(box().value).toBe("The bench blocks the door");
    // What you're typing isn't in the message yet.
    missing("Copy for Claude");
    await user.keyboard(" and the window{Enter}");
    expect(api.editNote.mock.calls[0]?.[1]).toBe("The bench blocks the door and the window");
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(button("Copy for Claude")).toBeTruthy();
  });

  it("saves nothing when nothing changed, or after Escape", async () => {
    const { user, change } = open(note());
    await user.click(button("Change what you said"));
    await user.keyboard("{Enter}");
    await user.click(button("Change what you said"));
    await user.keyboard(" and{Escape}");
    expect(screen.queryByRole("textbox")).toBeNull();
    await user.click(button("Change what you said"));
    await user.clear(box());
    await user.keyboard("{Enter}");
    expect(box()).toBeTruthy();
    expect(change).not.toHaveBeenCalled();
  });

  it("keeps what you typed if it couldn't be saved, or if Claude answers meanwhile", async () => {
    const { user, now } = open(note({ status: "claude" }), false);
    await user.click(button("Add to this note"));
    await user.keyboard("At night{Enter}");
    expect(api.addToNote.mock.calls[0]?.[1]).toBe("At night");
    now(note({ status: "check", fix: "Moved it" }));
    expect(box().value).toBe("At night");
    await user.keyboard("{Escape}");
    expect(button(/^Fixed/)).toBeTruthy();
    missing("Add to this note");
  });

  it("changes what you added, and removes it once it's empty", async () => {
    const { user } = open(note({ added: ADDED }));
    await user.click(button("Change what you added"));
    await user.keyboard(" a save{Enter}");
    expect(api.editAdded.mock.calls[0]?.slice(1)).toEqual([0, "Only after loading a save"]);
    await user.click(button("Change what you added"));
    await user.clear(box());
    await user.click(button("Remove"));
    expect(api.editAdded.mock.calls[1]?.slice(1)).toEqual([0, ""]);
  });

  it("says that Claude hasn't read it, until it's copied", async () => {
    const { user, now } = open(note({ status: "claude", added: ADDED, unread: true }));
    expect(screen.getByRole("status").textContent).toContain("hasn't read");
    await user.click(button("Copy again"));
    expect(writeText.mock.calls[0]?.[0]).toContain('"The bench blocks the door"\nAdded later: "Only after loading"\nC:');
    now(note({ status: "claude", added: ADDED }));
    expect(screen.getByRole("status").textContent).toContain("Copied");
  });

  it("shows what you added in between the fixes, as it happened", () => {
    const added = [...ADDED, { text: "The lamp too", at: "", tries: 1 }, { text: "And the well", at: "", tries: 5 }];
    open(note({ status: "claude", added, stillWrong: [{ fix: "Moved it", text: "Still there" }] }));
    const words = within(screen.getByRole("main")).getAllByText(/^(Only|Moved|Still|The lamp|And)/).map((it) => it.textContent);
    expect(words).toEqual(["Only after loading", "Moved it", "Still there", "The lamp too", "And the well"]);
  });

  it("isn't offered for a note that's waiting for your answer, or closed", () => {
    const { now } = open(note({ status: "check", fix: "Moved it", added: ADDED }));
    expect(screen.getByText("Only after loading")).toBeTruthy();
    missing(/^Change what|^Add to/);
    now(note({ status: "fixed" }));
    missing(/^Change what|^Add to/);
  });
});
