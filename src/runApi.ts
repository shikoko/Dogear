// What the windows ask the app about a plan's commands. The shapes match run_page.rs, runs.rs, printed.rs and strip.rs.
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { Plan } from "./planApi";

/** A line of what a command printed. */
export interface Line {
  /** From 1. It's 0 while the command runs. */
  number: number;
  text: string;
  /** It says what went wrong. */
  error: boolean;
}

/** How a command went the last time you ran it. */
export interface Run {
  number: number;
  /** The key of its step. */
  step: string;
  command: string;
  state: "running" | "worked" | "failed" | "stopped";
  /** When it started. */
  at: string;
  seconds: number;
  lines: number;
  /** The numbers of the lines that say error. */
  errors: number[];
  /** The lines to show first: the newest while it runs, the first error if it failed, or the last line. */
  excerpt: Line[];
}

export interface Runs {
  /** Where commands run. Empty until you choose it. */
  folder: string;
  /** Why they can't run there, if they can't. */
  problem: string;
  /** The git branch that's there now. */
  branch: string;
  /** What a running app says the folder is, until you choose one. */
  suggested: string;
  runs: Run[];
  /** When the one that's running last printed something. */
  heard: string;
  /** The command that's running, from any plan. */
  running: string;
  /** The ones that ran before in this project. */
  known: string[];
}

/** What the line over the app says. */
export interface Told {
  command: string;
  state: Run["state"];
  seconds: number;
  /** What opens its step. */
  shortcut: string;
}

type Which = Pick<Plan, "project" | "name">;
const which = ({ project, name }: Which) => ({ project, name });

export const runsOf = (plan: Which) => invoke<Runs>("runs", which(plan));
/** Only for when you press its button. `command` is what the button is beside, so nothing else can run. */
export const runCommand = (plan: Which, key: string, command: string) =>
  invoke<void>("run_command", { ...which(plan), key, command });
export const stopCommand = () => invoke<void>("stop_command");
/** Up to 2,000 lines, from this one on. */
export const printed = (plan: Which, number: number, from: number) =>
  invoke<string[]>("printed", { ...which(plan), number, from });
export const openPrinted = (plan: Which, number: number) => invoke<void>("open_printed", { ...which(plan), number });
/** How it went, as Claude is told it. */
export const runInWords = (plan: Which, number: number) => invoke<string>("run_in_words", { ...which(plan), number });
export const keepFolder = (project: string, folder: string) => invoke<void>("use_folder", { project, folder });
/** Asks with Windows' own window. */
export const chooseFolder = (project: string) => invoke<void>("choose_folder", { project });

/** A command started, printed something or ended. */
export const onRun = (handler: () => void) => listen("run", handler);
export const toldRun = () => invoke<Told | null>("told_run");
