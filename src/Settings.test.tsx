import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Overview } from "./api";
import { Notebook } from "./Notebook";

const api = vi.hoisted(() => ({
  overview: vi.fn(),
  notes: vi.fn(),
  fixedNotes: vi.fn(),
  openApps: vi.fn(),
  appPicture: vi.fn(),
  addApp: vi.fn(),
  removeApp: vi.fn(),
  setSeconds: vi.fn(),
  setPaused: vi.fn(),
  setShortcut: vi.fn(),
  setVideoShortcut: vi.fn(),
  setPlanShortcut: vi.fn(),
  onShortcut: vi.fn(),
  checkForUpdate: vi.fn(),
  restartToUpdate: vi.fn(),
  setAutoUpdate: vi.fn(),
  setBetas: vi.fn(),
  connection: vi.fn(),
  onChanged: vi.fn(),
}));
vi.mock("./api", () => api);
vi.mock("./cloudApi", () => ({ cloudCopy: () => new Promise(() => {}), onCloudCopy: async () => () => {} }));
vi.mock("./planApi", () => ({ plans: async () => [], backToStep: vi.fn() }));
vi.mock("@tauri-apps/api/window", () => ({ getCurrentWindow: () => ({ isMaximized: async () => false }) }));

const NOW: Overview = {
  settings: { shortcut: "Ctrl+F9", videoShortcut: "", planShortcut: "Alt+A", seconds: 10, paused: false, apps: [{ exe: "lantern.exe", project: "Lantern" }], names: {}, autoUpdate: true },
  folder: "C:\\Users\\you\\Dogear",
  recording: null,
  waitingFor: null,
  recordingProblem: "",
  settingsProblem: "",
  shortcutProblem: "",
  secondsRange: [3, 30],
  running: [],
  update: { version: "0.1.0", supported: true, betas: false, stage: "idle", found: "", checked: null, problem: "" },
};

beforeEach(() => {
  for (const command of Object.values(api)) command.mockReset().mockResolvedValue(undefined);
  api.overview.mockResolvedValue(NOW);
  api.onChanged.mockResolvedValue(() => {});
  api.onShortcut.mockResolvedValue(() => {});
  api.notes.mockResolvedValue([]);
  api.fixedNotes.mockResolvedValue([]);
  api.connection.mockResolvedValue({ claude: "off", other: "", claudeUsed: "", another: null, settings: "", message: "" });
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

  it("waits for an app that's opening, without calling it a problem", async () => {
    api.overview.mockResolvedValue({ ...NOW, waitingFor: { exe: "lantern.exe", title: "" } });
    await openSettings();
    expect(await status()).toBe("Waiting for Lantern to open");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByText("Recording now")).toBeNull();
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

  it("has one shortcut until you press a second one", async () => {
    await openSettings();
    expect(screen.getByRole("button", { name: "One shortcut" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText(/Again, while the note box is open/)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Two shortcuts" }));
    expect(api.setVideoShortcut).not.toHaveBeenCalled();
    expect(screen.getByText(/the first one still does both/)).toBeTruthy();
    // It's listening already.
    await userEvent.keyboard("{Alt>}[KeyW]{/Alt}");
    expect(api.setVideoShortcut).toHaveBeenCalledWith("Alt+W");
  });

  it("goes back to one, and says so if both are the same", async () => {
    const two = { ...NOW, settings: { ...NOW.settings, videoShortcut: "Alt+W" } };
    api.overview.mockResolvedValue(two);
    api.setVideoShortcut.mockRejectedValueOnce("Ctrl+F9 is already the shortcut for an image. Choose another one for a video.");
    await openSettings();
    await userEvent.click(screen.getByRole("button", { name: /^Video shortcut: Alt\+W/ }));
    // Windows gives a shortcut that's in use to Dogear, and not to the notebook.
    act(() => (api.onShortcut.mock.calls.at(-1)?.[0] as (keys: string) => void)("Ctrl+F9"));
    expect(api.setVideoShortcut).toHaveBeenCalledWith("Ctrl+F9");
    expect((await screen.findByRole("alert")).textContent).toContain("already the shortcut for an image");
    api.overview.mockResolvedValue(NOW);
    await userEvent.click(screen.getByRole("button", { name: "One shortcut" }));
    expect(api.setVideoShortcut).toHaveBeenLastCalledWith("");
    expect(screen.queryByRole("alert")).toBeNull();
    // The second one comes back if you want two again.
    await userEvent.click(await screen.findByRole("button", { name: "Two shortcuts" }));
    expect(api.setVideoShortcut).toHaveBeenLastCalledWith("Alt+W");
  });

  it("changes the test plan shortcut, says why if it can't, and turns it off", async () => {
    api.setPlanShortcut.mockRejectedValueOnce("Ctrl+F9 is already the shortcut for a note. Choose another one.");
    await openSettings();
    await userEvent.click(screen.getByRole("button", { name: /^Test plan shortcut: Alt\+A/ }));
    act(() => (api.onShortcut.mock.calls.at(-1)?.[0] as (keys: string) => void)("Ctrl+F9"));
    expect(api.setPlanShortcut).toHaveBeenCalledWith("Ctrl+F9");
    expect((await screen.findByRole("alert")).textContent).toContain("already the shortcut for a note");
    api.overview.mockResolvedValue({ ...NOW, settings: { ...NOW.settings, planShortcut: "" } });
    await userEvent.click(screen.getByRole("button", { name: "Turn it off" }));
    expect(api.setPlanShortcut).toHaveBeenLastCalledWith("");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("button", { name: "Turn it off" })).toBeNull();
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
