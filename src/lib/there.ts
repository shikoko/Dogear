import { type Listed, type Running, takeMeThere, takeMeTo } from "../api";
import type { Step } from "../planApi";
import { positionOf } from "./details";
import { isOneLine, runsIn } from "./inApp";

/** How you get to a spot in the app. */
export interface Way {
  project: string;
  /** The note that was made there. Empty for a place that a step has. */
  note: string;
  /** The app takes you there itself. If it can't, you paste the command in it. */
  goes: boolean;
  /** It's never shown. */
  command: string;
}

/** What the app said gets you back there. */
function commandOf({ place }: Listed["note"]): string {
  const said = place?.goThere;
  const command = typeof said === "string" ? said.trim() : "";
  return isOneLine(command) ? command : "";
}

/** It only takes you somewhere while a build is running that says it can. */
const canGo = (project: string, apps: Running[]) => apps.some((it) => it.project === project && it.takesYouThere);

/** Back to where you made a note. Null if the app didn't say where that was. */
export function wayThere({ project, id, note }: Listed, apps: Running[]): Way | null {
  const goes = canGo(project, apps);
  const command = commandOf(note);
  return command || (goes && positionOf(note)) ? { project, note: id, goes, command } : null;
}

/** "go 120 40 8" has only numbers, and "go baker" a name. there.rs says the same. */
const hasNumbers = (command: string) =>
  command
    .split(/\s+/)
    .slice(1)
    .every((word) => /^[-+]?(\d+\.?\d*|\.\d+)$/.test(word));

/** To a place that a step has. An app that takes you to a spot does that with numbers. A name is a command like any other. */
export function wayTo(project: string, command: string, checks: Listed | null | undefined, apps: Running[]): Way {
  // The app said more about the place of a note, like the weather.
  const back = checks ? wayThere(checks, apps) : null;
  if (back?.goes && back.command === command) return back;
  const goes = isOneLine(command) && ((hasNumbers(command) && canGo(project, apps)) || runsIn(project, command, apps));
  return { project, note: "", goes, command };
}

/** Back to where the note that a step checks was made, unless the step says itself where to go. */
export function wayAt(step: Step, checks: Listed | null | undefined, apps: Running[]): Way | null {
  return checks && !step.parts.some((part) => part.what === "there") ? wayThere(checks, apps) : null;
}

/** What the button says, everywhere. It's short, as the small box has all its keys on one line. */
export const says = ({ goes }: Way) => (goes ? "Go there" : "Copy spot");

/** More about it, for when you point at it. */
export function tells({ goes, note }: Way): string {
  if (!goes) return "Copy the command that takes you there, to paste in the app";
  return note ? "Go back to where you made this note" : "Go to this place in the app";
}

/** Asks the app to take you there. With `stays`, the small box doesn't close. */
export const goThere = ({ project, note, command }: Way, stays = false) =>
  note ? takeMeThere({ project, id: note }, stays) : takeMeTo(project, command, stays);
