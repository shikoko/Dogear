import type { Listed, Running } from "../api";
import { positionOf } from "./details";

/** How a note gets you back to where you made it. */
export interface Way {
  /** The app takes you there itself. If it can't, you paste the command in it. */
  goes: boolean;
  command: string;
}

/** What the app said gets you back there, if it can be pasted as it is: with a line break, it would be two commands. */
function commandOf({ place }: Listed["note"]): string {
  const said = place?.goThere;
  const command = typeof said === "string" ? said.trim() : "";
  return /[\p{Cc}\p{Cf}]/u.test(command) ? "" : command;
}

/** Null if the app didn't say where you were. */
export function wayThere({ project, note }: Listed, apps: Running[]): Way | null {
  const yours = apps.filter((it) => it.project === project);
  const command = commandOf(note);
  if (yours.some((it) => it.takesYouThere)) return command || positionOf(note) ? { goes: true, command } : null;
  // While it's closed, nobody knows whether it can. Pressing the button then says to open it.
  return command ? { goes: yours.length === 0, command } : null;
}
