import type { Answer, Plan, Section, Step } from "../planApi";

// Steps that depend on how another one went, as in plan_ways.rs: a step can end with a question that Yes or No answers, and
// the ones after it can be for one of the two.

export const everyStep = (plan: Plan): Step[] => plan.sections.flatMap((section) => section.steps);

/** What you said to a step's question. */
export function saidYes(answer: Answer | undefined): boolean | undefined {
  const said = answer?.verdict === "done" ? answer.text?.trim().toLowerCase() : "";
  return said === "yes" ? true : said === "no" ? false : undefined;
}

export const sayingYes = (yes: boolean): Answer => ({ verdict: "done", text: yes ? "Yes" : "No" });

/** It's one for you to do. Undefined while that isn't known. */
export function isNeeded(plan: Plan, { only }: Step): boolean | undefined {
  if (!only) return true;
  const asks = everyStep(plan).find((step) => step.key === only.step);
  const above = asks && isNeeded(plan, asks);
  if (!above) return above;
  const yes = saidYes(plan.answers[only.step]);
  return yes === undefined ? undefined : yes === only.yes;
}

/** The steps of a section that are for you to do. */
export const neededIn = (plan: Plan, section: Section): Step[] => section.steps.filter((step) => isNeeded(plan, step));

/** A step, and what comes after it for each answer. */
export interface Twig {
  step: Step;
  ways: Way[];
}

export interface Way {
  /** The key of the step that asks. */
  asked: string;
  yes: boolean;
  /** The question, if the step that asks isn't the one right above. */
  asks: string;
  twigs: Twig[];
}

/** The steps of a section, with each one that depends on an answer under the step that asks. */
export function treeOf(steps: Step[]): Twig[] {
  const tree: Twig[] = [];
  for (const step of steps) {
    const twig: Twig = { step, ways: [] };
    const last = tree.at(-1);
    if (step.only && last) wayTo(step.only, last, steps).twigs.push(twig);
    else tree.push(twig);
  }
  return tree;
}

function wayTo({ step: asked, yes }: NonNullable<Step["only"]>, last: Twig, steps: Step[]): Way {
  const asker = under(last, asked);
  // Another step can be between the one that asks and this one. It stays where it is in the plan.
  const above = asker ?? last;
  const found = above.ways.find((way) => way.asked === asked && way.yes === yes);
  if (found) return found;
  const asks = asker ? "" : (steps.find((step) => step.key === asked)?.asks ?? "");
  const way = { asked, yes, asks, twigs: [] };
  above.ways.push(way);
  return way;
}

const below = (twig: Twig): Twig[] => [twig, ...twig.ways.flatMap((way) => way.twigs.flatMap(below))];

const under = (twig: Twig, key: string) => below(twig).find((it) => it.step.key === key);

export const countOf = (way: Way): number => way.twigs.flatMap(below).length;
