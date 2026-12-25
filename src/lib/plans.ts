import type { Listed } from "../api";
import { type Answer, type Part, type Plan, planResults, type Step, toldResults } from "../planApi";
import { copyText } from "./clipboard";
import { neededIn } from "./ways";

export const keyOf = (plan: Plan) => `${plan.project}/${plan.name}`;

/** The steps there are to do. One for another answer than yours isn't. */
export const stepsOf = (plan: Plan): Step[] => plan.sections.flatMap((section) => neededIn(plan, section));

/** What to call it. */
export const nameOf = (plan: Plan) => plan.branch || plan.title || plan.name;

/** What to call it in a list. A part starts with its number, because the end of a long title is cut off. */
export function inList(plan: Plan): string {
  const words = plan.title || nameOf(plan);
  return plan.part && !/^\W*(part\s*)?\d/i.test(words) ? `${plan.part.number}. ${words}` : words;
}

export type State = Answer["verdict"] | "open";

export const stateOf = (plan: Plan, step: Step): State => plan.answers[step.key]?.verdict ?? "open";

/** How many steps have no answer yet. */
export const left = (plan: Plan) => stepsOf(plan).filter((step) => stateOf(plan, step) === "open").length;

/** There's something left to do, or to tell Claude. */
export const canEnd = (plan: Plan) => stepsOf(plan).some((step) => !plan.answers[step.key]?.told);

/** The same, and you didn't end it. One that can't be read needs you too. */
export const isGoing = (plan: Plan) => !!plan.unreadable || (!plan.ended && canEnd(plan));

/** It's over, and Claude knows every answer. */
export const isTold = (plan: Plan) =>
  stepsOf(plan).every((step) => (plan.answers[step.key] ? plan.answers[step.key]?.told : plan.ended));

/** What the plan says about itself, under its title. */
export const introOf = ({ sections: [first] }: Plan): string => (first && !first.name ? first.about : "");

/** The part of the same round to go on with: the next one, or else one before it. `plans` has a round's parts in order. */
export function nextPart(plan: Plan, plans: Plan[]): Plan | undefined {
  const at = plans.indexOf(plan);
  const follows = (it: Plan | undefined, before: Plan | undefined) => !!it?.part && !!before?.part && it.part.number > before.part.number;
  let [first, last] = [at, at];
  while (follows(plans[first], plans[first - 1])) first -= 1;
  while (follows(plans[last + 1], plans[last])) last += 1;
  return [...plans.slice(at + 1, last + 1), ...plans.slice(first, at)].find(isGoing);
}

/** How many steps have each answer. */
export function tally(plan: Plan): Record<State, number> {
  const found = { done: 0, wrong: 0, skipped: 0, open: 0 };
  for (const step of stepsOf(plan)) found[stateOf(plan, step)] += 1;
  return found;
}

/** "Step 6 of 13", or "Question 1 of 2". */
export function placeOf(plan: Plan, step: Step): string {
  const ask = step.kind === "ask";
  const all = stepsOf(plan).filter((it) => !ask || it.kind === "ask");
  return `${ask ? "Question" : "Step"} ${all.findIndex((it) => it.key === step.key) + 1} of ${all.length}`;
}

export const sectionOf = (plan: Plan, step: Step) =>
  plan.sections.find((section) => section.steps.some((it) => it.key === step.key));

/** There's a fix to look at, or there was when you said that it's fixed. */
export const answerable = ({ note }: Listed) => !!note.fix && (note.status === "check" || note.status === "fixed");

/** The notes you made while testing it, the newest first. */
export const madeOn = (plan: Plan, notes: Listed[]) =>
  notes.filter((it) => it.project === plan.project && it.note.plan === plan.name);

/** The note was made at this step, whatever the step was called then. */
export const isAt = (step: Step, { note }: Listed) => step.key === note.step || step.was.includes(note.step ?? "");

/** The notes that go along with the results, new ones and what's wrong now, each with the step it's about. */
export function alongWith(plan: Plan, notes: Listed[]): { note: Listed; step: string }[] {
  const steps = stepsOf(plan);
  return notes.flatMap((note) => {
    const madeHere = note.note.plan === plan.name;
    const wrong = steps.findIndex((step) => step.note === note.id && stateOf(plan, step) === "wrong");
    if (wrong < 0 && !(madeHere && note.note.status === "new")) return [];
    const at = madeHere ? steps.findIndex((step) => isAt(step, note)) : wrong;
    return [{ note, step: at < 0 ? "" : `Step ${at + 1}` }];
  });
}

/** What you typed at a step and haven't saved, by the steps' keys. */
export const draftAt = (drafts: Record<string, string>, step: Step | undefined) =>
  step && [step.key, ...step.was].map((key) => drafts[key]).find((text) => text !== undefined);

/** Copies how it went for Claude, and only then writes down that Claude knows. */
export async function copyResults(plan: Plan): Promise<void> {
  const results = await planResults(plan);
  await copyText(results.text);
  await toldResults(plan, results.notes);
}

/** What to call a step. */
export const titleOf = (step: Step) => step.title || step.text;

const copied = (parts: Part[]) => parts.filter((part) => part.what !== "run").flatMap((part) => part.commands);

/** Everything there is to copy or to go to in it, in the order it's needed. A command that Dogear can run isn't copied. */
export const commandsOf = (step: Step): string[] => [...step.commands, ...copied(step.parts)];

/** What goes with the parts before it: the next thing to see, the command to run for something to do, or where to go for it. */
const goesWith = (part: Part, first: Part, last: Part) =>
  (part.what === "see" && first.what === "see") ||
  (part.what === "run" && (first.what === "do" || first.what === "run")) ||
  // After a command, the place is what comes next.
  (part.what === "there" && (last.what === "there" || (last.what === "do" && last.commands.length === 0)));

/** Its parts, with the ones that go together in one line. */
export function linesOf(step: Step): [Part, ...Part[]][] {
  const lines: [Part, ...Part[]][] = [];
  for (const part of step.parts) {
    const line = lines.at(-1);
    if (line && goesWith(part, line[0], line.at(-1) ?? line[0])) line.push(part);
    else lines.push([part]);
  }
  return lines;
}

/** The key that copies the first command of this part, from 1. */
export const keyAt = (step: Step, part: Part): number =>
  step.commands.length + copied(step.parts.slice(0, step.parts.indexOf(part))).length + 1;

/** How long the step takes, if it waits only once. */
export function onlyWait(step: Step): Part | undefined {
  const waits = step.parts.filter((part) => part.what === "wait");
  return waits.length === 1 ? waits[0] : undefined;
}

/** The note it checks. */
export const checkedAt = (plan: Plan, step: Step, notes: Listed[]) =>
  notes.find((it) => it.project === plan.project && it.id === step.note);

/** The start of what you said in a note that's deleted. Its name has that: "2026-12-24 184210 the-bench-blocks-the-door". */
export function saidIn(id: string): string {
  const words = /^[\d-]+ \d+ (\S+)/.exec(id)?.[1]?.split("-") ?? [];
  // The name has six words at most.
  return words.length > 0 ? capital(words.join(" ")) + (words.length < 6 ? "" : "…") : id;
}

/** One without words goes by its commands. */
const inCommands = (step: Step) =>
  [...step.commands, ...step.parts.flatMap((part) => (part.what === "there" ? ["Go there"] : part.commands))].join(", ");

/** A step in a few words. One for each of several notes is told by its note. */
export const wordsOf = (step: Step, checks: Listed | undefined): string =>
  (step.of > 1 && (checks?.note.text ?? saidIn(step.note))) || titleOf(step).replaceAll("`", "") || inCommands(step);

/** What a step says about itself in a list of them. */
export const SAID = { done: "Done", wrong: "Wrong", skipped: "Skipped", stop: "Stop", ask: "Question", again: "Test again", open: "" };

export function kindOf(plan: Plan, step: Step): keyof typeof SAID {
  const state = stateOf(plan, step);
  if (state !== "open") return state;
  if (step.kind !== "step") return step.kind;
  return plan.before[step.key] ? "again" : "open";
}

/** The other notes of the same step, each with the step to answer it at. */
export const besides = (plan: Plan, step: Step): Step[] =>
  step.of > 1 ? stepsOf(plan).filter((it) => it.of > 1 && it.text === step.text && it.key !== step.key) : [];

export const capital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);

/** A step's words, with what's between backticks apart. */
export const inParts = (text: string) =>
  text.split("`").length % 2 === 1
    ? text.split("`").map((words, index) => ({ words, code: index % 2 === 1 }))
    : [{ words: text, code: false }];
