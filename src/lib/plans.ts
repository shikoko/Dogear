import type { Listed } from "../api";
import { type Answer, type Plan, planResults, type Step, toldResults } from "../planApi";
import { copyText } from "./clipboard";

export const keyOf = (plan: Plan) => `${plan.project}/${plan.name}`;

export const stepsOf = (plan: Plan): Step[] => plan.sections.flatMap((section) => section.steps);

/** What to call it. */
export const nameOf = (plan: Plan) => plan.branch || plan.title || plan.name;

export type State = Answer["verdict"] | "open";

export const stateOf = (plan: Plan, step: Step): State => plan.answers[step.key]?.verdict ?? "open";

/** How many steps have no answer yet. */
export const left = (plan: Plan) => stepsOf(plan).filter((step) => stateOf(plan, step) === "open").length;

/** How many steps have each answer. */
export function tally(plan: Plan): Record<State, number> {
  const found = { done: 0, wrong: 0, skipped: 0, open: 0 };
  for (const step of stepsOf(plan)) found[stateOf(plan, step)] += 1;
  return found;
}

/** Each project's newest plan, which is the one to test, by the projects' names. */
export function current(plans: Plan[]): Plan[] {
  const found = new Map<string, Plan>();
  for (const plan of plans) if (!found.has(plan.project)) found.set(plan.project, plan);
  return [...found.values()].sort((a, b) => a.project.localeCompare(b.project));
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

/** Copies how it went for Claude, and only then writes down that Claude knows. */
export async function copyResults(plan: Plan): Promise<void> {
  const results = await planResults(plan);
  await copyText(results.text);
  await toldResults(plan, results.notes);
}

/** What to call a step. */
export const titleOf = (step: Step) => step.title || step.text;

/** The other notes of the same step, each with the step to answer it at. */
export const besides = (plan: Plan, step: Step): Step[] =>
  step.of > 1 ? stepsOf(plan).filter((it) => it.of > 1 && it.text === step.text && it.key !== step.key) : [];

export const capital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);

/** A step's words, with what's between backticks apart. */
export const inParts = (text: string) =>
  text.split("`").length % 2 === 1
    ? text.split("`").map((words, index) => ({ words, code: index % 2 === 1 }))
    : [{ words: text, code: false }];
