import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Listed, Status, Target } from "./api";
import { Notebook } from "./Notebook";
import type { Plan } from "./planApi";
import { plan } from "./testPlan";

const api = vi.hoisted(() => ({ overview: vi.fn(), notes: vi.fn(), fixedNotes: vi.fn(), nameProject: vi.fn(), onChanged: vi.fn() }));
const planApi = vi.hoisted(() => ({ plans: vi.fn(), goToStep: vi.fn(), addPlan: vi.fn() }));
vi.mock("./api", () => api);
vi.mock("./cloudApi", () => ({ cloudCopy: () => new Promise(() => {}), onCloudCopy: async () => () => {} }));
vi.mock("./planApi", () => planApi);
vi.mock("@tauri-apps/api/window", () => ({ getCurrentWindow: () => ({ isMaximized: async () => false }) }));
vi.mock("@tauri-apps/api/core", () => ({ convertFileSrc: (path: string) => `asset:${path}` }));

function note(project: string, text: string, status: Status = "new", window = ""): Listed {
  const empty = { fix: "", at: "", picture: "", clip: "", frames: [], clipSeconds: 0, problem: "" };
  return { project, id: text, folder: "", unreadable: "", note: { ...empty, app: `${project}.exe`, text, status, window, place: { level: "Town" } } };
}

let names: Record<string, string> = {};
let waitingFor: Target | null = null;

beforeEach(() => {
  names = {};
  waitingFor = null;
  localStorage.clear();
  for (const command of [...Object.values(api), ...Object.values(planApi)]) command.mockReset().mockResolvedValue(undefined);
  api.overview.mockImplementation(async () => {
    const apps = [{ exe: "editor.exe", project: "Editor" }];
    const problems = { recordingProblem: "", settingsProblem: "", shortcutProblem: "" };
    const settings = { shortcut: "Alt+Q", seconds: 10, paused: false, apps, names };
    return { settings, folder: "", recording: { exe: "editor.exe", title: "" }, waitingFor, secondsRange: [3, 30], running: [], update: { stage: "idle" }, ...problems };
  });
  api.fixedNotes.mockResolvedValue([]);
  api.onChanged.mockResolvedValue(() => {});
  api.nameProject.mockImplementation(async (project: string, name: string) => void (names = { [project]: name }));
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

async function open(notes: Listed[], plans: Plan[] = []) {
  api.notes.mockResolvedValue(notes);
  planApi.plans.mockResolvedValue(plans);
  const user = userEvent.setup();
  render(<Notebook />);
  await user.click(await screen.findByRole("button", { name: /^All \d/ }));
  return user;
}
const sidebar = () => within(screen.getByRole("navigation"));
const button = (name: string | RegExp) => sidebar().getByRole("button", { name });
const cards = () => [...document.querySelectorAll(".card strong")].map((it) => it.textContent);
const NOTES = [note("Editor", "Bench"), note("Paint", "Brush", "check"), note("Editor", "Lamp", "fixed")];

describe("the projects in the sidebar", () => {
  it("shows one project at a time, with its plans, and remembers it", async () => {
    const plans = [plan({ project: "Editor", title: "Rain" }), plan({ project: "Paint", title: "Layers", name: "layers" })];
    const user = await open(NOTES, plans);
    expect(cards()).toEqual(["Brush", "Bench", "Lamp"]);
    expect(screen.getAllByText(/^(Paint|Editor)$/, { selector: ".card small span" })).toHaveLength(3);
    await user.click(button("All projects"));
    expect(button(/^Paint/).textContent).toBe("Paint 1");
    await user.click(button("Editor"));
    expect(cards()).toEqual(["Bench", "Lamp"]);
    expect(document.querySelector(".card small")?.textContent).toBe("");
    expect([button("All 2"), button("New 1"), button("Check this 0")].every(Boolean)).toBe(true);
    expect([sidebar().queryByText("Rain"), sidebar().queryByText("Layers")].map(Boolean)).toEqual([true, false]);

    cleanup();
    await open(NOTES, plans);
    expect(cards()).toEqual(["Bench", "Lamp"]);
  });

  it("goes to all of a project's notes when you choose it, from a plan too", async () => {
    const user = await open(NOTES, [plan({ project: "Editor", title: "Rain" })]);
    await user.click(button(/^Rain/));
    expect(button(/^Rain/).getAttribute("aria-pressed")).toBe("true");
    await user.click(button("All projects"));
    await user.click(button(/^Paint/));
    expect(cards()).toEqual(["Brush"]);
    expect(button(/^All/).getAttribute("aria-pressed")).toBe("true");
  });

  it("has nothing to choose with only one project", async () => {
    await open([note("Editor", "Bench")]);
    expect(button("Editor").hasAttribute("disabled")).toBe(true);
    expect(cards()).toEqual(["Bench"]);
  });

  it("closes the list again with Escape", async () => {
    const user = await open(NOTES);
    await user.click(button("All projects"));
    await user.keyboard("{Escape}");
    expect(sidebar().queryByRole("button", { name: /^Paint/ })).toBeNull();
  });

  it("shows the project you add a plan to", async () => {
    const user = await open(NOTES);
    await user.click(button("All projects"));
    await user.click(button(/^Paint/));
    await user.click(button("Add a plan"));
    expect(screen.getByLabelText<HTMLSelectElement>("Project").value).toBe("Paint");
    await user.selectOptions(screen.getByLabelText("Project"), "Editor");
    await user.type(screen.getByLabelText("The plan"), "1. Walk");
    const added = plan({ project: "Editor", title: "Walk" });
    planApi.addPlan.mockResolvedValue(added);
    planApi.plans.mockResolvedValue([added]);
    await user.click(screen.getByRole("button", { name: /^Add the plan/ }));
    expect((await sidebar().findByRole("button", { name: /^Walk/ })).getAttribute("aria-pressed")).toBe("true");
    expect(button("Editor")).toBeTruthy();
  });
});

describe("naming a project", () => {
  const GAME = [note("Editor", "Bench", "new", "LanternTown (64-bit)")];

  it("suggests what its windows say, and shows the name everywhere", async () => {
    const user = await open(GAME);
    expect(screen.getByText("Recording Editor")).toBeTruthy();
    await user.click(button("Name this project"));
    expect(screen.getByLabelText<HTMLInputElement>("The project's name").value).toBe("Lantern Town");
    await user.keyboard("{Enter}");
    expect(api.nameProject).toHaveBeenCalledWith("Editor", "Lantern Town");
    expect(await sidebar().findByRole("button", { name: "Lantern Town" })).toBeTruthy();
    expect(screen.getByText("Recording Lantern Town")).toBeTruthy();
    expect(screen.getAllByRole("definition")[0]?.textContent).toBe("Lantern Town");
  });

  it("waits for it to open by its new name", async () => {
    names = { Editor: "Lantern Town" };
    waitingFor = { exe: "editor.exe", title: "" };
    await open(GAME);
    expect(screen.getByText("Waiting for Lantern Town to open")).toBeTruthy();
  });

  it("keeps the old name without Enter, or if the new one is taken", async () => {
    const user = await open(GAME);
    await user.click(button("Name this project"));
    await user.keyboard("{Escape}");
    expect(button("Editor")).toBeTruthy();
    api.nameProject.mockRejectedValue("There's another project called Paint.");
    await user.click(button("Name this project"));
    await user.keyboard("Paint{Enter}");
    expect((await screen.findByRole("alert")).textContent).toContain("another project called Paint");
    expect(screen.getByLabelText<HTMLInputElement>("The project's name").value).toBe("Paint");
    await user.click(screen.getByRole("main"));
    expect(button("Editor")).toBeTruthy();
  });
});
