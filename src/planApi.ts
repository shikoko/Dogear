// What the windows ask the app about test plans. The shapes match plan.rs, plan_parts.rs, plans.rs and plan_page.rs.
import { invoke } from "@tauri-apps/api/core";

/** One of the things a step takes, in the order they happen. */
export interface Part {
  /** `run` is a command that Dogear can run, and `there` one that takes you to a place, which is only a button. `commit` is the branch to commit on, `files` what goes in, and `message` its message. */
  what: "do" | "run" | "there" | "menu" | "wait" | "see" | "commit" | "files" | "message";
  /** Empty for a menu, a command to run, a place, a branch and a message. Commands in the middle of a sentence are between backticks. */
  text: string;
  /** The way through a menu, from the first one to what to choose. */
  menu: string[];
  /** What to copy for this part, or the one command to run. */
  commands: string[];
  /** The branch to commit on isn't there yet. */
  new: boolean;
}

export interface Step {
  key: string;
  /** Other keys it had before. A note says the one from when it was made. */
  was: string[];
  kind: "step" | "stop" | "ask";
  /** Commands in the middle of a sentence are between backticks. */
  text: string;
  /** What to call it, if parts of it were found in its words. */
  title: string;
  /** What there is to copy, in order, that isn't in one of its parts. */
  commands: string[];
  parts: Part[];
  /** The id of the note it checks. */
  note: string;
  /** A step that checks several notes is one step for each: which of them this is, from 1, and how many there are. */
  turn: number;
  of: number;
  /** Why it has to be tested again. */
  again: string;
  /** A question about how it went, which Yes or No answers. */
  asks: string;
  /** It's only for one answer to another step's question. */
  only: { step: string; yes: boolean } | null;
}

export interface Section {
  name: string;
  /** Sentences that aren't steps. */
  about: string;
  steps: Step[];
}

export interface Answer {
  verdict: "done" | "wrong" | "skipped";
  /** "Yes" or "No" for a step that asks. */
  text?: string;
  /** It was in results you copied. */
  told?: boolean;
  /** The version the plan was for then. */
  version?: string;
}

export interface Plan {
  project: string;
  name: string;
  file: string;
  /** When it was written. */
  at: string;
  title: string;
  branch: string;
  version: string;
  /** Which part of a round of testing it is, if it says so. */
  part: { number: number; of: number | null } | null;
  sections: Section[];
  /** The key of the step you're on. Empty after the last one. */
  on: string;
  /** By the steps' keys. */
  answers: Record<string, Answer>;
  /** What you said last time about steps that have to be tested again. */
  before: Record<string, Answer>;
  /** You've been past its first page, for this version of the app. */
  begun: boolean;
  /** You ended it yourself, and there's nothing new to test in it since. */
  ended: boolean;
  unreadable: string;
}

export interface Results {
  text: string;
  /** The new notes in it, which are Claude's once it has this. */
  notes: string[];
}

type Which = Pick<Plan, "project" | "name">;
const which = ({ project, name }: Which) => ({ project, name });

/** Every plan, the newest first. The parts of one round of testing are together, from the first to the last. */
export const plans = () => invoke<Plan[]>("plans");
export const addPlan = (project: string, text: string) => invoke<Plan>("add_plan", { project, text });
/** Null takes the answer back. `goOn` goes to the next step. */
export const answerStep = (plan: Which, key: string, answer: Answer | null, goOn: boolean) =>
  invoke<void>("answer_step", { ...which(plan), key, answer, goOn });
/** What's wrong at a step, typed in the notebook: a new note, or more about the note it checks. */
export const wrongAtStep = (plan: Which, key: string, text: string) => invoke<void>("wrong_at_step", { ...which(plan), key, text });
export const goToStep = (plan: Which, key: string) => invoke<void>("go_to_step", { ...which(plan), key });
export const planResults = (plan: Which) => invoke<Results>("plan_results", which(plan));
export const toldResults = (plan: Which, notes: string[]) => invoke<void>("told_results", { ...which(plan), notes });
/** Ends the plan, or goes on with it. */
export const endPlan = (plan: Which, end: boolean) => invoke<void>("end_plan", { ...which(plan), end });
export const deletePlan = (plan: Which) => invoke<void>("delete_plan", which(plan));
/** The file that tells an agent how to write a plan for this project. */
export const planGuide = (project: string) => invoke<string>("plan_guide", { project });

/** From the step in the small box to a note about what's wrong there, and back. */
export const writeOnStep = () => invoke<void>("write_on_step");
export const backToStep = () => invoke<void>("back_to_step");
/** Gives the app the keyboard. The step goes on showing. */
export const backToApp = () => invoke<void>("back_to_app");
