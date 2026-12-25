import type { Running } from "../api";
import type { Step } from "../planApi";
import { commandsOf, keyAt } from "./plans";
import { ELSEWHERE, isOneLine } from "./there";

/** A command with a number of its own. */
export interface Numbered {
  text: string;
  /** The app runs it by itself. If it doesn't, you paste it there. */
  runs: boolean;
}

const firstWord = (command: string) => (command.trim().split(/\s+/)[0] ?? "").toLowerCase();

/** An app that's running says that it runs this one. running.rs says the same. */
const runsIn = (project: string, command: string, apps: Running[]) =>
  isOneLine(command) &&
  apps.some((app) => app.project === project && (app.runsCommands ?? []).some((it) => it.toLowerCase() === firstWord(command)));

/** What each number is for, from 1. */
export function numbersOf(project: string, step: Step, apps: Running[]): Numbered[] {
  // A branch or a commit's message can start with the same word as a command.
  const others = step.parts.filter((part) => ELSEWHERE.includes(part.what) && part.what !== "run");
  const notForIt = new Set(others.flatMap((part) => part.commands.map((_, index) => keyAt(step, part) + index)));
  return commandsOf(step).map((text, index) => ({ text, runs: !notForIt.has(index + 1) && runsIn(project, text, apps) }));
}
