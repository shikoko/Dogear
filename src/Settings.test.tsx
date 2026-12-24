import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Overview } from "./api";
import { Notebook } from "./Notebook";

const api = vi.hoisted(() => ({
  overview: vi.fn(),
  notes: vi.fn(),
  openApps: vi.fn(),
  appPicture: vi.fn(),
  addApp: vi.fn(),
  removeApp: vi.fn(),
  setSeconds: vi.fn(),
  setPaused: vi.fn(),
  setShortcut: vi.fn(),
  onChanged: vi.fn(),
}));
vi.mock("./api", () => api);
vi.mock("@tauri-apps/api/window", () => ({ getCurrentWindow: () => ({ isMaximized: async () => false }) }));

const NOW: Overview = {
  settings: { shortcut: "Ctrl+F9", seconds: 10, paused: false, apps: [{ exe: "lantern.exe", project: "Lantern" }] },
  folder: "C:\\Users\\you\\Dogear",
  recording: null,
  recordingProblem: "",
  settingsProblem: "",
  shortcutProblem: "",
  secondsRange: [3, 30],
};

beforeEach(() => {
  for (const command of Object.values(api)) command.mockReset().mockResolvedValue(undefined);
  api.overview.mockResolvedValue(NOW);
  api.onChanged.mockResolvedValue(() => {});
  api.notes.mockResolvedValue([]);
  api.openApps.mockResolvedValue([
    { exe: "lantern.exe", title: "Lantern" },
    { exe: "paint.exe", title: "Untitled" },
    { exe: "studio.exe", title: "My game" },
    { exe: "studio.exe", title: "Studio" },
  ]);
});
afterEach(cleanup);

const status = async () => (await screen.findByRole("status")).textContent;

async function openSettings() {
  render(<Notebook />);
  await userEvent.click(await screen.findByRole("button", { name: "Settings" }));
}

describe("settings", () => {
  it("says what's being recorded, on the app's card too", async () => {
    api.overview.mockResolvedValue({ ...NOW, recording: { exe: "lantern.exe", title: "Level 2" } });
    await openSettings();
    expect(await status()).toBe("Recording Lantern");
    expect(screen.getByText("Recording now")).toBeTruthy();
  });

  it("opens and closes with the gear", async () => {
    await openSettings();
    const gear = screen.getByRole("button", { name: "Settings" });
    expect(gear.getAttribute("aria-pressed")).toBe("true");
    await userEvent.click(gear);
    expect(screen.queryByText("Apps Dogear may record")).toBeNull();
  });

  it("says when nothing is", async () => {
    await openSettings();
    expect(await status()).toBe("Not recording");
    expect(screen.queryByText("Recording now")).toBeNull();
  });

  it("pauses and carries on", async () => {
    await openSettings();
    await userEvent.click(await screen.findByRole("button", { name: "Pause recording" }));
    expect(api.setPaused).toHaveBeenCalledWith(true);
  });

  it("adds an open app that isn't on the list yet", async () => {
    await openSettings();
    await userEvent.click(await screen.findByRole("button", { name: "Add an open app" }));
    await screen.findByRole("option", { name: "Untitled" });
    expect(screen.queryByRole("option", { name: "Lantern" })).toBeNull();
    await userEvent.selectOptions(screen.getByLabelText("App"), "Untitled");
    await userEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(api.addApp).toHaveBeenCalledWith("paint.exe", "Paint");
  });

  it("finds a game that shares its program with an editor, and says both are added", async () => {
    await openSettings();
    await userEvent.click(await screen.findByRole("button", { name: "Add an open app" }));
    await screen.findByRole("option", { name: "My game" });
    await userEvent.selectOptions(screen.getByLabelText("App"), "My game");
    expect(screen.getByText("Adds every window of studio.exe.")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(api.addApp).toHaveBeenCalledWith("studio.exe", "My game");
  });

  it("changes the shortcut, and says why if it can't", async () => {
    api.setShortcut.mockRejectedValue("Another app already uses Ctrl+Shift+A. Choose another shortcut.");
    await openSettings();
    await userEvent.click(await screen.findByRole("button", { name: /^Shortcut: Ctrl\+F9/ }));
    await userEvent.keyboard("{Control>}{Shift>}[KeyA]{/Shift}{/Control}");
    expect(api.setShortcut).toHaveBeenCalledWith("Ctrl+Shift+A");
    expect((await screen.findByRole("alert")).textContent).toContain("Another app already uses");
  });
});
