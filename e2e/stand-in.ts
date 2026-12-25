import type { Page } from "@playwright/test";
import type { Fixed, Listed, NoteView, Overview, Status } from "../src/api";
import type { Answer, Plan, Step } from "../src/planApi";
import type { Runs } from "../src/runApi";
import type { Info } from "../src-tauri/setup/ui/api";

/** What the pages are told. A function here would be lost on its way into the page, so it's all data. */
export interface Answers {
  /** Which window the page is in. */
  label: "notebook" | "note" | "strip" | "setup";
  overview?: Overview;
  notes?: Listed[];
  fixed?: Fixed[];
  noteBox?: NoteView;
  /** The first one is what the note box shows, if it shows a step. */
  plans?: Plan[];
  /** How the plans' commands went. */
  runs?: Runs;
  /** Every line a command printed. */
  printed?: string[];
  info?: Info;
  /** What you say to the note box. */
  said?: string;
  /** Commands that fail, and what they say. */
  fails?: Record<string, string>;
  /** Commands that never come back, to look at the progress. */
  hangs?: string[];
  others?: Record<string, unknown>;
}

/** The commands the page sent, in order: "close_note", and what it sent with it. */
export const sent = (page: Page) => page.evaluate(() => (window as unknown as { sent: [string, unknown][] }).sent);

/** The pages whose window can change its size: `fit_note` does for the small box. */
const fitted = new WeakSet<Page>();

export async function openPage(page: Page, answers: Answers) {
  if (answers.label === "note" && !fitted.has(page)) {
    fitted.add(page);
    await page.exposeFunction("fitWindow", (height: number) => page.setViewportSize({ width: page.viewportSize()?.width ?? 520, height }));
  }
  await page.addInitScript(standIn, answers);
  await page.goto(answers.label === "setup" ? "http://localhost:4174" : "http://localhost:4173");
}

/** Takes the place of Tauri in the page. It runs there, so it can't use anything from this file. */
function standIn(answers: Answers) {
  const listeners: Record<string, number[]> = {};
  const callbacks = new Map<number, (event: unknown) => void>();
  const sent: [string, unknown][] = [];
  const notes = answers.notes ?? [];

  const plans = answers.plans ?? [];
  const box = answers.noteBox;
  if (box?.plan) box.plan = plans[0] ?? box.plan;

  /** What the app does with a plan, for a step without a note. */
  function plan(command: string, args: Record<string, unknown>): unknown {
    const found = plans.find((it) => it.name === args.name) ?? plans[0];
    const key = String(args.key);
    if (command === "plans") return structuredClone(plans);
    if (command === "plan_guide") return "C:\\guide.md";
    if (command === "plan_results") return { name: found?.name, text: "How it went", notes: [] };
    if (command === "write_on_step" && box) [box.plan, box.back, box.step] = [null, true, "Step 1 of 5"];
    if (command === "back_to_step" && box) box.plan = found ?? null;
    if (command === "go_to_step" && found) {
      const first = found.sections.flatMap((section) => section.steps).find((it) => !found.answers[it.key])?.key ?? "";
      [found.on, found.begun] = [key || first, found.begun || key !== ""];
    }
    if (command === "told_results" && found) for (const answer of Object.values(found.answers)) answer.told = true;
    if (command === "end_plan" && found) [found.ended, found.on] = [args.end === true, args.end ? "" : (found.sections[0]?.steps[0]?.key ?? "")];
    if ((command === "answer_step" || command === "wrong_at_step") && found) {
      const answer = command === "wrong_at_step" ? { verdict: "wrong", text: args.text } : args.answer;
      delete found.before[key];
      if (answer) found.answers[key] = answer as Answer;
      else delete found.answers[key];
      const steps = found.sections.flatMap((section) => section.steps);
      const left = ({ key, only }: Step) => !found.answers[key] && (!only || found.answers[only.step]?.text === (only.yes ? "Yes" : "No"));
      const after = steps.slice(steps.findIndex((it) => it.key === key) + 1).find(left) ?? steps.find(left);
      if (args.goOn !== false) found.on = after?.key ?? "";
    }
    tell(command.endsWith("on_step") || command === "back_to_step" ? "note-box" : "changed");
    return command === "add_plan" ? found : null;
  }
  /** What the app does with a plan's commands. One you run is still running until you stop it. */
  function run(command: string, args: Record<string, unknown>): unknown {
    const runs = answers.runs;
    if (command === "printed") return (answers.printed ?? []).slice(Number(args.from) - 1);
    if (command === "run_in_words") return "How it went";
    if (!runs || command === "runs") return structuredClone(runs);
    if (command === "use_folder") runs.folder = String(args.folder);
    if (command === "run_command") {
      const [step, text] = [String(args.key), String(args.command)];
      const at = new Date().toISOString();
      runs.runs = runs.runs.filter((it) => it.step !== step || it.command !== text);
      const number = Math.max(0, ...runs.runs.map((it) => it.number)) + 1;
      runs.runs.push({ number, step, command: text, state: "running", at, seconds: 0, lines: 0, errors: [], excerpt: [] });
      [runs.running, runs.heard] = [text, at];
    }
    if (command === "stop_command") {
      for (const it of runs.runs) if (it.state === "running") it.state = "stopped";
      runs.running = "";
    }
    tell("run");
    return null;
  }
  const RUNS = /^(runs|printed|open_printed|run_in_words|run_command|stop_command|use_folder|choose_folder)$/;
  const PLANS = /^(plans|(add|delete)_plan|plan_(guide|results)|told_results|end_plan|(answer|wrong_at|go_to|write_on|back_to)_step)$/;

  function tell(event: string, payload: unknown = null) {
    for (const id of listeners[event] ?? []) callbacks.get(id)?.({ event, id, payload });
  }
  /** What the program that listens tells. */
  let talk = 0;
  function hear(command: string, args: Record<string, unknown>) {
    if (command === "listen_to_me") {
      talk = Number(args.number);
      tell("talk", { told: "listening", number: talk, microphone: "Microphone" });
      for (const loud of [0.1, 0.4, 0.9, 1, 0.7, 0.2, 0, 0.6, 0.8, 0.3]) tell("talk", { told: "loud", number: talk, loud });
    }
    if (command === "write_it_down") tell("talk", { told: "said", number: talk, text: answers.said ?? "" });
  }
  function changed() {
    tell("changed");
  }
  function move(args: { id?: string }, status: Status) {
    const found = notes.find((it) => it.id === args.id);
    if (found) found.note.status = status;
    changed();
  }

  /** What the app does when you change a note. */
  function rewrite(command: string, { id, text, at }: { id?: string; text?: string; at?: number }) {
    const note = notes.find((it) => it.id === id)?.note;
    if (!note || text === undefined) return;
    const added = note.added ?? [];
    if (command === "edit_note") note.text = text;
    if (command === "add_to_note") note.added = [...added, { text, at: "2026-12-24T10:05:00+00:00" }];
    if (command === "edit_added") note.added = added.map((it, index) => (index === at ? { ...it, text } : it)).filter((it) => it.text);
    note.unread = note.status === "claude";
    changed();
  }

  /** What the app does when you say what notes are about. */
  function relabel(command: string, args: Record<string, unknown>) {
    for (const { project, id, note } of notes) {
      if (project !== args.project) continue;
      if (command === "rename_part" && note.part === args.from) note.part = String(args.to);
      if (command === "label_note" && id === args.id) Object.assign(note, { kind: args.kind, part: args.part, yourLabels: true });
    }
    changed();
  }

  async function invoke(command: string, args: Record<string, unknown> = {}): Promise<unknown> {
    if (command === "plugin:event|listen") {
      (listeners[String(args.event)] ??= []).push(Number(args.handler));
      return args.handler;
    }
    if (command === "plugin:window|is_maximized") return false;
    if (command.startsWith("plugin:event|")) return null;
    sent.push([command, args]);
    if (answers.hangs?.includes(command)) return new Promise(() => {});
    const failure = answers.fails?.[command];
    if (failure) throw failure;
    if (answers.others && command in answers.others) return answers.others[command];
    if (command === "overview") return answers.overview;
    if (command === "notes") return structuredClone(notes);
    if (command === "fixed_notes") return answers.fixed ?? [];
    if (PLANS.test(command)) return plan(command, args);
    if (RUNS.test(command)) return run(command, args);
    if (/^(listen_to_me|write_it_down)$/.test(command)) hear(command, args);
    if (command === "note_box") return structuredClone(box);
    if (command === "fit_note") return (window as unknown as { fitWindow: (height: unknown) => Promise<void> }).fitWindow(args.height);
    if (command === "info") return answers.info;
    if (command === "check_folder") return { ok: true, problem: null };
    if (command === "running") return false;
    if (command === "given_to_claude" || command === "send_back") move(args, "claude");
    if (/^(edit_note|add_to_note|edit_added)$/.test(command)) rewrite(command, args);
    if (command === "label_note" || command === "rename_part") relabel(command, args);
    if (command === "close_note") move(args, "fixed");
    if (command === "check_again") move(args, "check");
    return null;
  }

  // Playwright makes the screen as small as the page.
  if (answers.label === "note") Object.defineProperty(window.screen, "availHeight", { value: 1040 });

  let last = 0;
  Object.assign(window, {
    sent,
    __TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener: () => {} },
    __TAURI_INTERNALS__: {
      invoke,
      metadata: { currentWindow: { label: answers.label }, currentWebview: { label: answers.label } },
      transformCallback: (callback: (event: unknown) => void) => {
        callbacks.set(++last, callback);
        return last;
      },
      unregisterCallback: (id: number) => callbacks.delete(id),
      // Every picture is a grey one: there are no files behind the page.
      convertFileSrc: () => "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='16' height='9'/>",
    },
  });
}

/** Text that's cut off without the "…" that says so, and anything that makes the page itself scroll sideways. */
export function cutOff(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const found: string[] = [];
    if (document.documentElement.scrollWidth > window.innerWidth) found.push("The page is wider than its window");
    for (const element of document.querySelectorAll<HTMLElement>("body *")) {
      const text = [...element.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim());
      const style = getComputedStyle(element);
      if (!text || style.visibility === "hidden" || element.offsetWidth === 0) continue;
      const box = element.getBoundingClientRect();
      const said = style.textOverflow === "ellipsis" || style.webkitLineClamp !== "none";
      const over = element.scrollWidth > element.clientWidth + 1 && style.display !== "inline" && !said;
      if (over || box.right > window.innerWidth + 1) found.push(`"${element.textContent?.trim().slice(0, 60)}"`);
    }
    return found;
  });
}
