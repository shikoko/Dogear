import type { Listed } from "../api";
import { keyOf } from "./notes";

/** Fixes that are tried together, because they're on the same branch. */
export interface Branch {
  /** Empty if Claude didn't say. */
  name: string;
  project: string;
  /** What to do before the fixes show, in order. */
  steps: string[];
  notes: Listed[];
}

/** Where the last fix is. It moves to `stillWrong` when the note goes back to Claude. */
function lastFix({ note }: Listed): { fixBranch?: string; fixSteps?: string[] } {
  return note.status === "claude" ? (note.stillWrong?.at(-1) ?? note) : note;
}

/** The notes by branch, in the order they came. The ones without a branch are last. */
export function byBranch(notes: Listed[]): Branch[] {
  const branches = new Map<string, Branch>();
  for (const listed of notes) {
    const { fixBranch = "", fixSteps = [] } = lastFix(listed);
    const name = fixBranch.trim();
    const key = `${listed.project}/${name}`;
    const branch = branches.get(key) ?? { name, project: listed.project, steps: [], notes: [] };
    branch.steps = together(branch.steps, fixSteps);
    branch.notes.push(listed);
    branches.set(key, branch);
  }
  return [...branches.values()].sort((a, b) => Number(!a.name) - Number(!b.name));
}

/** Both lists as one, with each step once. A step only one of them has goes after the step it came after there. */
function together(steps: string[], more: string[]): string[] {
  const all = [...steps];
  let after = -1;
  for (const step of more.map((words) => words.trim()).filter(Boolean)) {
    const found = all.findIndex((it) => it.toLowerCase() === step.toLowerCase());
    after = found < 0 ? after + 1 : found;
    if (found < 0) all.splice(after, 0, step);
  }
  return all;
}

/** The note to check after this one: the next, or the first again. None if this was the last. */
export function nextAfter(waiting: Listed[], done: Listed): Listed | undefined {
  const at = waiting.findIndex((it) => keyOf(it) === keyOf(done));
  return waiting[at + 1] ?? (at > 0 ? waiting[0] : undefined);
}

/** Why Claude's side is empty. */
export function whyNoAfter({ whyNoAfter: reason, clipSeconds, askedForVideo }: Listed["note"]): string {
  if (reason) return reason;
  if (clipSeconds > 0 && !askedForVideo) return "Claude got this note before Dogear asked for a video of the fix.";
  return "Claude didn't say why.";
}
