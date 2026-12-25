import type { Listed, Running } from "../api";
import type { Step } from "../planApi";
import { runsIn } from "./inApp";
import { type Way, wayTo } from "./there";

/** A command or a place with a number of its own. */
export interface Numbered {
  text: string;
  /** The app does it by itself. If it doesn't, you paste it there. */
  runs: boolean;
  /** How to get there, for a place. */
  way?: Way;
}

/** What each number is for, from 1. It has the same ones as `commandsOf`, in the same order. */
export function numbersOf(project: string, step: Step, checks: Listed | null | undefined, apps: Running[]): Numbered[] {
  const run = (text: string) => ({ text, runs: runsIn(project, text, apps) });
  const go = (text: string) => {
    const way = wayTo(project, text, checks, apps);
    return { text, runs: way.goes, way };
  };
  // A branch or a commit's message can start with the same word as a command.
  const copy = (text: string) => ({ text, runs: false });
  const inPart = step.parts
    .filter((part) => part.what !== "run")
    .flatMap((part) => part.commands.map(part.what === "there" ? go : part.what === "do" ? run : copy));
  return [...step.commands.map(run), ...inPart];
}
