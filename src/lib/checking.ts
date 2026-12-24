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

/** It went back to Claude, who hasn't answered yet. */
export const sentBack = ({ note }: Listed) => note.status === "claude" && !note.fix && !!note.stillWrong?.length;

/** You've answered it, and can still change that. */
export const answered = (listed: Listed) => listed.note.status === "fixed" || sentBack(listed);

/** The note as it was when you checked it: its last fix moves to `stillWrong` when it goes back to Claude. */
export function asChecked(listed: Listed): Listed {
  const last = listed.note.stillWrong?.at(-1);
  if (!last || !sentBack(listed)) return listed;
  const { fix, fixBranch, fixSteps, fixVersion, fixPicture, fixVideo, fixIsPreview, whyNoAfter } = last;
  const stillWrong = listed.note.stillWrong?.slice(0, -1);
  const checked = { fix, fixBranch, fixSteps, fixVersion, fixPicture, fixVideo, fixIsPreview, whyNoAfter, stillWrong };
  return { ...listed, note: { ...listed.note, ...checked } };
}

/** "4 fixed, 1 still wrong" */
export function count(notes: Listed[]): string {
  const wrong = notes.filter(sentBack).length;
  const fixed = notes.length - wrong;
  return [fixed > 0 && `${fixed} fixed`, wrong > 0 && `${wrong} still wrong`].filter(Boolean).join(", ");
}

/** The notes by branch, in the order they came. The ones without a branch are last. */
export function byBranch(notes: Listed[]): Branch[] {
  const branches = new Map<string, Branch>();
  for (const listed of notes) {
    const { fixBranch = "", fixSteps = [] } = asChecked(listed).note;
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

/** The note to check after this one: the next that's left, or the first again. None if this was the last. */
export function nextAfter(all: Listed[], done: Listed): Listed | undefined {
  const at = all.findIndex((it) => keyOf(it) === keyOf(done));
  return [...all.slice(at + 1), ...all.slice(0, Math.max(at, 0))].find((it) => it.note.status === "check");
}

/** Why Claude's side is empty. */
export function whyNoAfter({ whyNoAfter: reason, clipSeconds, askedForVideo }: Listed["note"]): string {
  if (reason) return reason;
  if (clipSeconds > 0 && !askedForVideo) return "Claude got this note before Dogear asked for a video of the fix.";
  return "Claude didn't say why.";
}
