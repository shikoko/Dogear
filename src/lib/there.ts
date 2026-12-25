import { type Listed, type Running, takeMeThere, takeMeTo } from "../api";
import type { Part, Step } from "../planApi";
import { positionOf } from "./details";

/** How you get to a spot in the app. */
export interface Way {
  project: string;
  /** The note that was made there. Empty for a step's own command. */
  note: string;
  /** The app takes you there itself. If it can't, you paste the command in it. */
  goes: boolean;
  command: string;
}

/** It can be pasted as it is: with a line break, it would be two commands. */
const isOneLine = (command: string) => !/[\p{Cc}\p{Cf}]/u.test(command);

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

/** What these have to copy isn't for the app. */
const ELSEWHERE: Part["what"][] = ["run", "commit", "files", "message"];

/** To where a step is tested: where the note it checks was made, or else where its own command goes. That one has a button
 * that copies it already, so it's only here if the app takes you there. */
export function wayAt(project: string, step: Step, checks: Listed | null | undefined, apps: Running[]): Way | null {
  const back = checks ? wayThere(checks, apps) : null;
  if (back || !canGo(project, apps)) return back;
  const commands = [...step.commands, ...step.parts.filter((it) => !ELSEWHERE.includes(it.what)).flatMap((it) => it.commands)];
  const command = commands.find((it) => it.startsWith("go ") && isOneLine(it));
  return command ? { project, note: "", goes: true, command } : null;
}

/** What the button says, and what it says where there's less room. */
export const says = ({ goes }: Way) => (goes ? { long: "Take me there", short: "Go there" } : { long: "Copy the way there", short: "Copy spot" });

/** Asks the app to take you there. */
export const goThere = ({ project, note, command }: Way) => (note ? takeMeThere({ project, id: note }) : takeMeTo(project, command));
