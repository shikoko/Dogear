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
  checkForUpdate: vi.fn(),
  restartToUpdate: vi.fn(),
  setAutoUpdate: vi.fn(),
  setBetas: vi.fn(),
  onChanged: vi.fn(),
}));
vi.mock("./api", () => api);
vi.mock("@tauri-apps/api/window", () => ({ getCurrentWindow: () => ({ isMaximized: async () => false }) }));

const NOW: Overview = {
  settings: { shortcut: "Ctrl+F9", seconds: 10, paused: false, apps: [{ exe: "lantern.exe", project: "Lantern" }], autoUpdate: true },
  folder: "C:\\Users\\you\\Dogear",
  recording: null,
  recordingProblem: "",
  settingsProblem: "",
  shortcutProblem: "",
  secondsRange: [3, 30],
  update: { version: "0.1.0", supported: true, betas: false, stage: "idle", found: "", checked: null, problem: "" },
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

describe("updates", () => {
  const withUpdate = (update: Partial<Overview["update"]>) =>
    api.overview.mockResolvedValue({ ...NOW, update: { ...NOW.update, ...update } });

  it("looks for a new version when you ask", async () => {
    await openSettings();
    await userEvent.click(screen.getByRole("button", { name: "Check for updates" }));
    expect(api.checkForUpdate).toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Restart to update" })).toBeNull();
  });

  it("offers a new version in the title bar and the settings", async () => {
    withUpdate({ stage: "ready", found: "0.2.0" });
    await openSettings();
    expect(screen.getByText(/Version 0\.2\.0 is ready/)).toBeTruthy();
    const buttons = screen.getAllByRole("button", { name: "Restart to update" });
    expect(buttons).toHaveLength(2);
    for (const button of buttons) await userEvent.click(button);
    expect(api.restartToUpdate).toHaveBeenCalledTimes(2);
  });

  it("can't be asked twice while it's busy", async () => {
    withUpdate({ stage: "downloading", found: "0.2.0" });
    await openSettings();
    expect(screen.getByText("Downloading version 0.2.0…")).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Check for updates" }).disabled).toBe(true);
  });

  it("says why it couldn't look", async () => {
    withUpdate({ problem: "Dogear couldn't look for updates: no network" });
    await openSettings();
    expect(screen.getByText(/no network/)).toBeTruthy();
  });

  it("doesn't offer to update a copy built from the source", async () => {
    withUpdate({ supported: false });
    await openSettings();
    expect(screen.getByText(/built from the source/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Check for updates" })).toBeNull();
  });

  it("changes how it looks for updates", async () => {
    await openSettings();
    await userEvent.click(screen.getByRole("checkbox", { name: /every six hours/ }));
    expect(api.setAutoUpdate).toHaveBeenCalledWith(false);
    await userEvent.click(screen.getByRole("checkbox", { name: /before they're released/ }));
    expect(api.setBetas).toHaveBeenCalledWith(true);
  });
});
