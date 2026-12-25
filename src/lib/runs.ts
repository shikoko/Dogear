import type { Plan, Step } from "../planApi";
import type { Run, Runs } from "../runApi";
import { everyStep } from "./ways";

/** The commands of a step that Dogear can run, in order. */
export const toRun = (step: Step): string[] => step.parts.filter((part) => part.what === "run").flatMap((part) => part.commands);

const branchesOf = (plan: Plan): string[] =>
  everyStep(plan).flatMap((step) => step.parts.filter((part) => part.what === "commit").flatMap((part) => part.commands));

/** It has commands to run, or something to commit, so it matters where the project's code is. */
export const usesCode = (plan: Plan) => branchesOf(plan).length > 0 || everyStep(plan).some((step) => toRun(step).length > 0);

export const runOf = (runs: Runs | null, step: Step, command: string): Run | undefined =>
  runs?.runs.find((run) => run.step === step.key && run.command === command);

/** Commands can run now: there's a folder for them, and no other one is running. */
export const isReady = (runs: Runs | null) => !!runs?.folder && !runs.problem && !runs.running;

/** The one R runs: the first that hasn't worked yet. */
export const nextToRun = (runs: Runs | null, step: Step): string | undefined =>
  isReady(runs) ? toRun(step).find((command) => runOf(runs, step, command)?.state !== "worked") : undefined;

/** The folder is on another branch than the plan is for, and not on one it said to commit on. */
export const isElsewhere = (runs: Runs | null, plan: Plan) =>
  !!runs?.folder && !!runs.branch && !!plan.branch && ![plan.branch, ...branchesOf(plan)].includes(runs.branch);

/** "3 s", "1 min 42 s" or "1 h 5 min" */
export function took(seconds: number): string {
  const [hours, minutes] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60];
  if (hours > 0) return `${hours} h ${minutes} min`;
  return minutes > 0 ? `${minutes} min ${seconds % 60} s` : `${seconds % 60} s`;
}

/** How long ago this was, in whole seconds. */
export const since = (at: string, now: number) => Math.max(0, Math.floor((now - Date.parse(at)) / 1000));

/** "3 s", "Failed after 48 s" or "Stopped after 5 s" */
export function howItWent(run: Run, now: number): string {
  if (run.state === "running") return took(since(run.at, now));
  if (run.state === "worked") return took(run.seconds);
  return `${run.state === "failed" ? "Failed" : "Stopped"} after ${took(run.seconds)}`;
}

export const countOf = (lines: number) => `${lines.toLocaleString("en-US")} ${lines === 1 ? "line" : "lines"}`;

/** Longer than this, a command that says nothing may be waiting for an answer that nobody can give it. In seconds. */
const SILENT = 60;

export function silence(runs: Runs, now: number): string {
  const seconds = runs.heard ? since(runs.heard, now) : 0;
  if (seconds < SILENT) return "";
  return `It has printed nothing for ${took(seconds - (seconds % 60)).replace(" 0 s", "")}. If it's waiting for an answer, stop it and run it in a terminal.`;
}
