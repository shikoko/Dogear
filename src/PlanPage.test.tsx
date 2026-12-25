import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Listed, Running } from "./api";
import { stepsOf } from "./lib/plans";
import type { Answer, Plan } from "./planApi";
import { PlanPage } from "./PlanPage";
import { menu, part, plan, step } from "./testPlan";

const api = vi.hoisted(() => ({
  answerStep: vi.fn(),
  wrongAtStep: vi.fn(),
  goToStep: vi.fn(),
  planResults: vi.fn(),
  toldResults: vi.fn(),
  deletePlan: vi.fn(),
}));
vi.mock("./planApi", () => api);
vi.mock("@tauri-apps/api/core", () => ({ convertFileSrc: (path: string) => `asset:${path}` }));

const BENCH: Listed = {
  project: "Lantern",
  id: "bench",
  folder: "C:\\Dogear\\Lantern\\bench",
  unreadable: "",
  note: {
    text: "The bench blocks the door",
    status: "check",
    fix: "Moved the bench",
    app: "a.exe",
    window: "",
    at: "",
    picture: "picture.png",
    clip: "",
    frames: [],
    clipSeconds: 0,
    problem: "",
  },
};

const LAMP: Listed = { ...BENCH, id: "lamp", note: { ...BENCH.note, text: "The lamp shines through the wall", fix: "Added a shadow" } };

let now: Plan;
let show: () => void;
const onPlan = vi.fn();
const onNote = vi.fn();
const change = async (asked: Promise<void>) => {
  await asked;
  show();
  return true;
};
const writeText = vi.fn<(text: string) => Promise<void>>();

/** Answers as the app does: the next step is the next one without an answer. */
function answer(key: string, given: Answer | null, goOn: boolean) {
  const answers = { ...now.answers };
  if (given) answers[key] = given;
  else delete answers[key];
  const steps = stepsOf(now);
  const open = steps.filter((it) => !answers[it.key]);
  const after = open.find((it) => steps.indexOf(it) > steps.findIndex((other) => other.key === key)) ?? open[0];
  now = { ...now, answers, on: goOn ? (after?.key ?? "") : now.on };
}

beforeEach(() => {
  for (const command of [...Object.values(api), onPlan, onNote]) command.mockReset().mockResolvedValue(undefined);
  api.answerStep.mockImplementation(async (_: Plan, key: string, given: Answer | null, goOn: boolean) => answer(key, given, goOn));
  api.wrongAtStep.mockImplementation(async (_: Plan, key: string, text: string) => answer(key, { verdict: "wrong", text }, true));
  api.goToStep.mockImplementation(async (_: Plan, key: string) => void (now = { ...now, on: key }));
  api.planResults.mockResolvedValue({ text: "How it went", notes: [] });
  Element.prototype.scrollIntoView = vi.fn(async () => {});
  writeText.mockReset().mockResolvedValue(undefined);
});
afterEach(cleanup);

/** The agent gives every step an id. */
const withIds = (it: Plan): Plan => ({
  ...it,
  on: `id ${it.on}`,
  sections: it.sections.map((section) => ({
    ...section,
    steps: section.steps.map((one) => ({ ...one, key: `id ${one.key}`, was: [one.key] })),
  })),
});

function open(rest: Partial<Plan> = {}, others: Plan[] = [], running: Running[] = []) {
  now = plan(rest);
  const user = userEvent.setup();
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  const page = () => <PlanPage plan={now} others={others} notes={[BENCH, LAMP]} running={running} change={change} onNext={vi.fn()} onPlan={onPlan} onNote={onNote} />;
  const { rerender } = render(page());
  show = () => rerender(page());
  return user;
}
const title = () => screen.getByRole("heading", { level: 1 }).textContent;
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const tile = (name: string) => screen.getByRole("heading", { name }).parentElement?.querySelector(".number")?.getAttribute("aria-label");
const reaches = (words: string) => waitFor(() => expect(title()).toBe(words));

describe("a test plan", () => {
  it("goes from step to step with Enter, and stops where Claude has to answer first", async () => {
    const user = open();
    expect(title()).toBe("Build it");
    await user.keyboard("{Enter}");
    await reaches("Tell Claude");
    // Here Enter copies, so that holding it down can't go past the stop.
    await user.keyboard("{Enter}");
    await waitFor(() => expect(writeText).toHaveBeenCalledWith("How it went"));
    expect(title()).toBe("Tell Claude");
    await user.keyboard("g");
    await reaches("Walk in the rain");
  });

  it("asks what's wrong, and saves it for that step", async () => {
    const user = open({ on: "Walk in the rain" });
    await user.keyboard("w");
    await user.type(screen.getByLabelText("What's wrong?"), "It snows{Enter}");
    expect(api.wrongAtStep).toHaveBeenCalledWith(expect.anything(), "Walk in the rain", "It snows");
    await reaches("The bench");
    expect(screen.queryByLabelText("What's wrong?")).toBeNull();
  });

  it("leaves what you're typing alone when the agent gives the step an id", async () => {
    const user = open({ on: "Walk in the rain" });
    await user.keyboard("w");
    await user.type(screen.getByLabelText("What's wrong?"), "It sn");
    now = withIds(now);
    act(() => show());
    await user.type(screen.getByLabelText("What's wrong?"), "ows{Enter}");
    expect(api.wrongAtStep).toHaveBeenCalledWith(expect.anything(), "id Walk in the rain", "It snows");
  });

  it("keeps an answer you typed when the agent gives the step an id", async () => {
    const user = open({ on: "Is it too dark?" });
    await user.type(screen.getByLabelText("Your answer"), "A bit");
    now = withIds(now);
    act(() => show());
    expect(document.activeElement).toBe(screen.getByLabelText("Your answer"));
    await user.keyboard(" more{Enter}");
    expect(api.answerStep).toHaveBeenCalledWith(expect.anything(), "id Is it too dark?", { verdict: "done", text: "A bit more" }, true);
  });

  it("shows the fix that a step checks, and asks if it's fixed", async () => {
    const user = open({ on: "The bench" });
    expect(screen.getByText("Moved the bench")).toBeTruthy();
    await user.click(button("Fixed"));
    expect(api.answerStep).toHaveBeenCalledWith(expect.anything(), "The bench", { verdict: "done" }, true);
  });

  it("shows the menu, the wait and what you should see on their own", () => {
    const words = "Run Tools > Rain > Try It. After some minutes it rains";
    const long = step(words, {
      title: "Run Try It",
      parts: [menu("Tools", "Rain", "Try It"), part("wait", "some minutes"), part("see", "it rains"), part("see", "`stat wet` says 1")],
    });
    open({ on: words, sections: [{ name: "Rain", about: "Before the shops open.", steps: [long] }] });
    expect(title()).toBe("Run Try It");
    expect(screen.getAllByRole("listitem").filter((it) => it.title).map((it) => it.title)).toEqual(["Tools", "Rain", "Try It"]);
    for (const name of ["In the menu", "Wait", "You should see", "About this part"]) {
      expect(screen.getByRole("heading", { name })).toBeTruthy();
    }
    expect(screen.getByText("Some minutes")).toBeTruthy();
    expect(screen.getByText("It rains")).toBeTruthy();
    expect(screen.getByText("stat wet").tagName).toBe("CODE");
    expect(button("Run Try It").title).toBe(words);
  });

  it("shows each thing to do with its command, in order", async () => {
    const well = step("Draw water", {
      parts: [part("do", "go to the well", ["go well"]), part("see", "the cat"), part("do", "lower the bucket"), part("do", "", ["moon full"])],
    });
    const user = open({ on: "Draw water", sections: [{ name: "", about: "", steps: [well] }] });
    const lines = [...document.querySelectorAll(".step-parts > li")].map((it) => it.textContent);
    expect(lines).toEqual(["Go to the wellgo well", "You should seeThe cat", "Lower the bucket", "Commandmoon full"]);
    await user.click(button("Copy moon full"));
    expect(writeText).toHaveBeenCalledWith("moon full");
  });

  it("keeps commands together if nothing says what each is for", () => {
    const well = step("Go. It shines", { title: "Go", commands: ["go well", "moon full"], parts: [part("see", "It shines")] });
    open({ on: "Go. It shines", sections: [{ name: "", about: "", steps: [well] }] });
    expect(screen.getByRole("heading", { name: "Commands" }).parentElement?.querySelectorAll(".command")).toHaveLength(2);
    expect(document.querySelectorAll(".command")).toHaveLength(2);
  });

  it("shows every note that a step checks, one after another", async () => {
    const both = { text: "Walk to the bakery", of: 2 };
    const steps = [step("bakery [bench]", { ...both, note: "bench", turn: 1 }), step("bakery [lamp]", { ...both, note: "lamp", turn: 2 })];
    const user = open({ on: "bakery [bench]", sections: [{ name: "", about: "", steps }] });
    expect(screen.getByRole("heading", { name: "Is your note fixed? 1 of 2" })).toBeTruthy();
    // It's in the list too.
    expect(screen.getAllByText("The bench blocks the door")).toHaveLength(2);
    await user.click(button("Fixed"));
    expect(await screen.findByRole("heading", { name: "Is your note fixed? 2 of 2" })).toBeTruthy();
    expect(title()).toBe("Walk to the bakery");
    expect(screen.getByText("Added a shadow")).toBeTruthy();
    expect(screen.getByRole("img", { name: "Fixed" })).toBeTruthy();
    await user.click(button(/^The bench blocks the door/));
    expect(await screen.findByRole("heading", { name: "Is your note fixed? 1 of 2" })).toBeTruthy();
  });

  it("says that a note is deleted, and still has the others", async () => {
    const both = { text: "Walk to the bakery", of: 2 };
    const old = "2026-11-20 184210 too-dark-here";
    const steps = [step("bakery [old]", { ...both, note: old, turn: 1 }), step("bakery [lamp]", { ...both, note: "lamp", turn: 2 })];
    const user = open({ on: "bakery [old]", sections: [{ name: "", about: "", steps }], answers: { "bakery [old]": { verdict: "done" } } });
    expect(screen.getByRole("heading", { name: "Your note 1 of 2" })).toBeTruthy();
    expect(screen.getByText("This note is deleted.")).toBeTruthy();
    // In the list, and at the step.
    expect(screen.getAllByText("Too dark here")).toHaveLength(2);
    await user.click(screen.getByRole("button", { name: /2 of 2/ }));
    expect(await screen.findByRole("heading", { name: "Is your note fixed? 2 of 2" })).toBeTruthy();
    expect(button("Too dark here 1 of 2 Fixed")).toBeTruthy();
  });

  it("shows a note without a fix, and opens it", async () => {
    const steps = [step("Look", { note: "gone" }), step("The dog", { note: "bench" })];
    const fix = BENCH.note.fix;
    BENCH.note.fix = "";
    const user = open({ on: "The dog", sections: [{ name: "", about: "", steps }] });
    BENCH.note.fix = fix;
    expect(screen.getByRole("heading", { name: "Your note" })).toBeTruthy();
    await user.click(button("The bench blocks the door"));
    expect(onNote).toHaveBeenCalledWith(BENCH);
    expect(button("Done")).toBeTruthy();
  });

  it("takes an answer back, and stays on the step", async () => {
    const user = open({ answers: { "Build it": { verdict: "done" } } });
    await user.click(button("Undo"));
    expect(api.answerStep).toHaveBeenCalledWith(expect.anything(), "Build it", null, false);
    expect(title()).toBe("Build it");
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  });

  it("ticks another step in the list without leaving this one", async () => {
    const user = open();
    await user.click(button("Tick: Walk in the rain"));
    expect(api.answerStep).toHaveBeenCalledWith(expect.anything(), "Walk in the rain", { verdict: "done" }, false);
    expect(title()).toBe("Build it");
  });

  it("keeps an answer you're typing while you look at another step", async () => {
    const user = open({ on: "Is it too dark?" });
    await user.type(screen.getByLabelText("Your answer"), "A bit");
    await user.click(button("The bench"));
    await reaches("The bench");
    await user.click(button("Question: Is it too dark?"));
    expect(screen.getByLabelText<HTMLTextAreaElement>("Your answer").value).toBe("A bit");
    await user.keyboard("{Enter}");
    expect(api.answerStep).toHaveBeenCalledWith(expect.anything(), "Is it too dark?", { verdict: "done", text: "A bit" }, true);
  });

  it("shows what you said last time, and in which version", () => {
    open({ before: { "Build it": { verdict: "wrong", text: "It stopped", version: "0.4.11" } } });
    expect(screen.getByText("Test again")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "What you said last time, in 0.4.11" })).toBeTruthy();
    expect(screen.getByText("It stopped")).toBeTruthy();
  });

  it("says when you're running an older version than the plan is for", () => {
    open({}, [], [{ project: "Lantern", version: "0.4.9" }]);
    expect(screen.getByText("This plan is for 0.4.12, and you're running 0.4.9.")).toBeTruthy();
    cleanup();
    open({}, [], [{ project: "Lantern", version: "0.4.12" }]);
    expect(screen.queryByText(/This plan is for/)).toBeNull();
  });

  it("ends on how it went, and can go back to the last step", async () => {
    const answers = Object.fromEntries(stepsOf(plan()).map((it) => [it.key, { verdict: "done" as const }]));
    const user = open({ on: "", answers: { ...answers, "Is it too dark?": { verdict: "skipped" } } });
    expect(title()).toBe("That's the whole plan");
    expect(tile("Done")).toBe("4");
    expect(tile("Skipped")).toBe("1");
    await user.keyboard("{Enter}");
    await screen.findByText("The results are copied. Paste them to Claude.");
    await user.keyboard("{ArrowLeft}");
    await reaches("Is it too dark?");
  });

  it("follows the small box over the app", async () => {
    open();
    now = { ...now, on: "The bench" };
    show();
    await reaches("The bench");
  });

  it("copies a command", async () => {
    const user = open();
    await user.click(button("Copy npm run game"));
    expect(writeText).toHaveBeenCalledWith("npm run game");
  });

  it("lights up the mark under the pointer, says which step it is, and opens it with a click", async () => {
    const user = open({ answers: { "Build it": { verdict: "done" } }, on: "Tell Claude" });
    const marks = document.querySelectorAll(".lights u");
    const card = () => document.querySelector(".light-card")?.textContent;
    expect(marks).toHaveLength(5);
    await user.hover(marks[0]);
    expect(marks[0].className).toBe("is-done lit");
    expect(card()).toBe("Step 1 of 5DoneBuild it");
    await user.hover(marks[1]);
    expect(card()).toBe("Step 2 of 5You're hereTell Claude");
    expect(document.querySelectorAll(".lights .lit")).toHaveLength(1);
    await user.click(marks[3]);
    await reaches("The bench");
    await user.unhover(marks[3]);
    expect(card()).toBeUndefined();
  });

  it("presses the button you reached with Tab, instead of ticking the step", async () => {
    const user = open();
    button("Done").focus();
    await user.tab();
    expect(document.activeElement).toBe(button("Wrong"));
    await user.keyboard("{Enter}");
    expect(screen.getByLabelText("What's wrong?")).toBeTruthy();
    expect(api.answerStep).not.toHaveBeenCalled();
  });

  it("opens an earlier plan, and asks before it throws one away", async () => {
    const older = plan({ name: "older", branch: "feature/bag", at: "2026-12-20T10:00:00+00:00" });
    const user = open({}, [older]);
    await user.click(button(/^feature\/bag/));
    expect(onPlan).toHaveBeenCalledWith(older);
    await user.click(button("Move this plan to the Recycle Bin"));
    expect(api.deletePlan).not.toHaveBeenCalled();
    await user.click(button("Move it to the Recycle Bin"));
    expect(api.deletePlan).toHaveBeenCalled();
  });

  it("says why a plan can't be read, and offers nothing to answer", () => {
    open({ unreadable: "It isn't text.", sections: [], on: "" });
    expect(screen.getByRole("alert").textContent).toBe("It isn't text.");
    expect(screen.queryByRole("button", { name: /^Copy the results/ })).toBeNull();
  });
});
