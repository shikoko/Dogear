import type { Listed } from "../api";
import { suggestedProject } from "./names";
import { when } from "./notes";
import { versionOf } from "./version";

const words = (value: unknown) => (typeof value === "string" ? value.trim() : "");

/** The app's name, where `name` is what you call its project. If you didn't name it, one that tells Dogear where you are is called what its window says: a game run
    from an editor has the editor's program, and its own name only there. */
export function appName({ project, note }: Listed, name = project): string {
  const named = name !== project || project.toLowerCase() !== suggestedProject(note.app).toLowerCase();
  if (named || Object.keys(note.place ?? {}).length === 0) return name;
  // Without what's in brackets at the end, like "(64-bit Development)".
  return note.window.replace(/(\s*(\([^()]*\)|\[[^[\]]*\]))+\s*$/, "").trim() || project;
}

/** When it was made, with the time also after that day. */
export function dayAndTime(at: string, now = new Date()): string {
  const made = new Date(at);
  const day = when(at, now);
  const time = day && made.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return day === time ? day : `${day}, ${time}`;
}

/** The coordinates, if the app said them. */
export function positionOf({ place }: Listed["note"]): string {
  const { x, y, z } = (place?.position ?? {}) as Record<string, unknown>;
  return [x, y, z].filter((side) => typeof side === "number").map(Math.round).join(" ");
}

export const levelOf = ({ place }: Listed["note"]) => words(place?.level);

/** The version, or else the commit it was made from, or when it was made. More than one takes too much room. */
export function buildOf(note: Listed["note"], now?: Date): string {
  const { commit, builtAt } = note.place ?? {};
  const version = versionOf(note);
  const made = words(commit).slice(0, 7) || (words(builtAt) && dayAndTime(words(builtAt), now));
  return version || made;
}
