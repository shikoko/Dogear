import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Plan } from "./planApi";
import { PlanPage } from "./PlanPage";
import type { Runs } from "./runApi";
import { StepBox } from "./StepBox";
import { part, plan, run, runs, step } from "./testPlan";

const api = vi.hoisted(() => ({
  runsOf: vi.fn(),
  runCommand: vi.fn(),
  stopCommand: vi.fn(),
  printed: vi.fn(),
  openPrinted: vi.fn(),
  runInWords: vi.fn(),
  keepFolder: vi.fn(),
  chooseFolder: vi.fn(),
  onRun: vi.fn(),
}));
vi.mock("./runApi", () => api);
const plans = vi.hoisted(() => ({ answerStep: vi.fn(), goToStep: vi.fn(), writeOnStep: vi.fn(), deletePlan: vi.fn() }));
vi.mock("./planApi", () => plans);
vi.mock("./api", () => ({ onChanged: async () => () => {} }));

const [GET, BUILD] = ["git pull", "npm run build && npm run count"];
const build = step("Pull and build", {
  parts: [part("do", "Get the newest code"), part("run", "", [GET]), part("do", "Build it"), part("run", "", [BUILD]), part("see", "it's ready")],
});
const shown = (rest: Partial<Plan> = {}) => plan({ sections: [{ name: "", about: "", steps: [build, step("Walk")] }], on: build.key, ...rest });
const failed = run(build.key, BUILD, {
  number: 2,
  state: "failed",
  seconds: 48,
  lines: 900,
  errors: [300, 700],
  excerpt: [{ number: 299, text: "Checking", error: false }, { number: 300, text: "error: no puddles", error: true }],
});

let now: Runs;
/** Something happened to a command. */
let happened: () => void;
const writeText = vi.fn<(text: string) => Promise<void>>();

beforeEach(() => {
  for (const command of [...Object.values(api), ...Object.values(plans)]) command.mockReset().mockResolvedValue(undefined);
  api.runsOf.mockImplementation(async () => structuredClone(now));
  api.onRun.mockImplementation(async (handler: () => void) => {
    happened = handler;
    return () => {};
  });
  writeText.mockReset().mockResolvedValue(undefined);
});
afterEach(cleanup);

async function open(state: Partial<Runs> = {}, given = shown()) {
  now = runs(state);
  const user = userEvent.setup();
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  const change = async (asked: Promise<void>) => asked.then(() => true, () => false);
  render(<PlanPage plan={given} others={[]} notes={[]} running={[]} change={change} onNext={vi.fn()} onPlan={vi.fn()} onNote={vi.fn()} />);
  await waitFor(() => expect(api.runsOf).toHaveBeenCalled());
  await act(async () => {});
  return user;
}

describe("in the notebook", () => {
  it("runs only what you press, and says when it's the first time", async () => {
    const user = await open({ known: [GET] });
    expect(screen.getAllByText("First time")).toHaveLength(1);
    expect(api.runCommand).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: `Run ${BUILD}` }));
    expect(api.runCommand).toHaveBeenCalledExactlyOnceWith({ project: "Lantern", name: "rainy-evenings" }, build.key, BUILD);
  });

  it("runs the next one with R, and never with Enter", async () => {
    const user = await open();
    await user.keyboard("r");
    expect(api.runCommand).toHaveBeenLastCalledWith(expect.anything(), build.key, GET);
    await user.keyboard("{Enter}");
    expect(plans.answerStep).toHaveBeenCalled();
    expect(api.runCommand).toHaveBeenCalledOnce();
  });

  it("starts one once, however quickly you press", async () => {
    const user = await open();
    let started = () => {};
    api.runCommand.mockReturnValue(new Promise<void>((resolve) => (started = resolve)));
    await user.keyboard("rr");
    await user.click(screen.getByRole("button", { name: `Run ${BUILD}` }));
    expect(api.runCommand).toHaveBeenCalledOnce();
    await act(async () => started());
  });

  it("asks where the code is before anything runs", async () => {
    const user = await open({ folder: "", suggested: "D:\\Lantern" });
    expect(screen.queryByRole("button", { name: /^Run/ })).toBeNull();
    await user.keyboard("r");
    expect(api.runCommand).not.toHaveBeenCalled();
    expect(screen.getAllByRole("heading", { name: "Where is Lantern's code?" })).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: "Use this folder" }));
    expect(api.keepFolder).toHaveBeenCalledWith("Lantern", "D:\\Lantern");
    await user.click(screen.getByRole("button", { name: "Choose another" }));
    expect(api.chooseFolder).toHaveBeenCalledWith("Lantern");
  });

  it("says where commands run, and when that's another branch", async () => {
    const user = await open({ branch: "main" });
    expect(screen.getByText("D:\\Projects\\lantern-town")).toBeTruthy();
    expect(screen.getByText("is on main, and this plan is for feature/rain")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Change" }));
    expect(api.chooseFolder).toHaveBeenCalled();
  });

  it("shows the newest lines of one that runs, and stops it", async () => {
    const user = await open({ runs: [run(build.key, GET)] });
    now = runs({ running: BUILD, runs: [run(build.key, GET), { ...failed, state: "running", excerpt: [{ number: 0, text: "Packing", error: false }] }] });
    await act(async () => happened());
    expect(await screen.findByText("Packing")).toBeTruthy();
    expect(screen.getByText(/It keeps running/)).toBeTruthy();
    expect((screen.getByRole("button", { name: `Run ${GET} again` }) as HTMLButtonElement).disabled).toBe(true);
    await user.click(screen.getByRole("button", { name: "Stop" }));
    expect(api.stopCommand).toHaveBeenCalled();
  });

  it("goes from error to error in all it printed", async () => {
    api.printed.mockImplementation(async (_: unknown, __: number, from: number) => Array.from({ length: 201 }, (_, at) => `line ${from + at}`));
    api.runInWords.mockResolvedValue("It failed");
    const user = await open({ runs: [failed] });
    expect(screen.getByText("Failed after 48 s")).toBeTruthy();
    expect(screen.getByText("error: no puddles")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Copy" }));
    expect(writeText).toHaveBeenCalledWith("It failed");
    await user.click(screen.getByRole("button", { name: "Show all" }));
    expect(screen.getByText("900 lines, error 1 of 2")).toBeTruthy();
    expect(screen.getByText("line 300")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "The next error" }));
    expect(await screen.findByText("line 700")).toBeTruthy();
    expect(screen.getByText("900 lines, error 2 of 2")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Show less" }));
    expect(screen.getByText("error: no puddles")).toBeTruthy();
  });

  it("folds one that worked once another ran", async () => {
    const user = await open({ runs: [run(build.key, GET), failed] });
    expect(screen.queryByText("Already up to date.")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Show" }));
    expect(screen.getByText("Already up to date.")).toBeTruthy();
  });

  it("asks nothing about commands for a plan without any", async () => {
    render(<PlanPage plan={plan()} others={[]} notes={[]} running={[]} change={vi.fn()} onNext={vi.fn()} onPlan={vi.fn()} onNote={vi.fn()} />);
    await act(async () => {});
    expect(api.runsOf).not.toHaveBeenCalled();
  });
});

describe("in the small box", () => {
  async function openBox(state: Partial<Runs> = {}, given = shown()) {
    now = runs(state);
    const props = { checks: null, running: [], version: "", shortcut: "Alt+A", draft: undefined, fresh: true, onDraft: vi.fn(), onChanged: async () => {}, onClose: vi.fn() };
    render(<StepBox plan={given} {...props} />);
    await act(async () => {});
    return userEvent.setup();
  }

  it("runs the next one with R, and the others wait", async () => {
    const user = await openBox();
    expect(screen.getAllByText("R")).toHaveLength(1);
    await user.keyboard("r");
    expect(api.runCommand).toHaveBeenCalledExactlyOnceWith(expect.anything(), build.key, GET);
    await user.keyboard("{Enter}");
    expect(api.runCommand).toHaveBeenCalledOnce();
  });

  it("shows the first error in place of what you should see", async () => {
    await openBox({ runs: [run(build.key, GET), failed] });
    expect(screen.getByText("error: no puddles")).toBeTruthy();
    expect(screen.getByText("Claude gets the errors with your results.")).toBeTruthy();
    expect(screen.queryByText("It's ready")).toBeNull();
  });

  it("doesn't run what it can't show whole", async () => {
    const long = step("Build", { parts: [part("run", "", ["npm run build ".repeat(20)])] });
    const user = await openBox({}, shown({ sections: [{ name: "", about: "", steps: [long] }], on: long.key }));
    expect(screen.getByText(/too long to show here/)).toBeTruthy();
    await user.keyboard("r");
    expect(api.runCommand).not.toHaveBeenCalled();
  });

  it("sends you to the notebook if there's no folder yet", async () => {
    await openBox({ folder: "" });
    expect(screen.getAllByText("Open the notebook to say where the code is. It asks once.")).toHaveLength(1);
    expect(screen.queryByText("R")).toBeNull();
  });

  it("warns that the code is on another branch", async () => {
    await openBox({ branch: "main" });
    expect(screen.getByRole("alert").textContent).toBe("The code is on main, and the plan is for feature/rain.");
  });
});
