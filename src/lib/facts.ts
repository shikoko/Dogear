// What the app said about the moment you made a note (docs/telling-dogear.md), as something to filter and sort by.
import type { Listed } from "../api";
import { capital, kindOf, partOf, valuesOf } from "./labels";
import { versionOf } from "./version";

type Note = Listed["note"];

/** Something to tell notes apart by. */
export interface Field {
  key: string;
  name: string;
  /** Empty if a note doesn't have it. */
  of: (note: Note) => string;
  /** Seldom what you look for, so it only shows when you ask for more. */
  more?: boolean;
}

/** Longer than this it's a sentence, and not a name that comes back. */
const LONGEST = 40;

/** Text, or the name of a thing. Without what's in brackets at the end, as in "clear (set by hand)". */
function wordsIn(value: unknown): string {
  const said = typeof value === "object" && value !== null && "name" in value ? value.name : value;
  if (typeof said !== "string") return "";
  const words = said.replace(/\s*\([^()]*\)\s*$/, "").trim();
  return words.length > LONGEST || words.includes("\n") ? "" : capital(words);
}

const saidOf = (key: string) => (note: Note) => wordsIn(note.place?.[key]);

export const areaOf = saidOf("area");
export const lookingAtOf = saidOf("lookingAt");
export const weatherOf = saidOf("weather");

/** "18:40" as a part of the day: the minute itself never comes back. */
function timeOfDay({ place }: Note): string {
  const said = place?.timeOfDay;
  const hour = typeof said === "string" ? Number(/^(\d{1,2}):\d\d/.exec(said.trim())?.[1] ?? NaN) : NaN;
  if (!(hour < 24)) return "";
  return hour < 6 || hour >= 22 ? "Night" : hour < 12 ? "Morning" : hour < 18 ? "Afternoon" : "Evening";
}

/** Fewer frames a second than this look slow, and a frame this long is one you notice. */
const SLOW = 30;
const LONG_MS = 100;

/** How smoothly the app was running: how long it stood still, or else its frames a second. Null if it didn't say. */
export function framesOf({ place }: Note): { slow: boolean; words: string } | null {
  const number = (key: string) => (typeof place?.[key] === "number" ? place[key] : 0);
  const still = Math.max(number("longestFrameMs"), number("stuckSeconds") * 1000);
  if (still >= LONG_MS) return { slow: true, words: `Stood still for ${Number((still / 1000).toFixed(1))} s` };
  const frames = number("framesPerSecond");
  return frames > 0 ? { slow: frames < SLOW, words: `${Math.round(frames)} a second` } : null;
}

function howSmooth(note: Note): string {
  const frames = framesOf(note);
  return frames ? (frames.slow ? "Slow" : "Fine") : "";
}

const LABELS: Field[] = [
  { key: "kind", name: "Kind", of: (note) => capital(kindOf(note) ?? "") },
  { key: "part", name: "Part", of: partOf },
];

const COMMON: Field[] = [
  { key: "area", name: "Place", of: areaOf },
  { key: "level", name: "Level", of: saidOf("level") },
  { key: "weather", name: "Weather", of: weatherOf },
  { key: "version", name: "Version", of: versionOf },
  { key: "lookingAt", name: "Looking at", of: lookingAtOf, more: true },
  { key: "timeOfDay", name: "Time of day", of: timeOfDay, more: true },
  { key: "framesPerSecond", name: "Frames", of: howSmooth, more: true },
];

/** No use to sort by. */
const NEVER = new Set(["position", "camera", "commit", "builtAt", "goThere"]);

/** "playedIn" as "Played in". */
const nameOf = (key: string) =>
  capital(
    key
      .replace(/([a-z\d])([A-Z])/g, "$1 $2")
      .replace(/_/g, " ")
      .toLowerCase(),
  );

/** Everything that some notes can be told apart by, with whatever the app calls its own. */
export function fieldsOf(notes: Listed[]): Field[] {
  // A level can be a whole town, so a place in it says more.
  const places = notes.some((it) => areaOf(it.note));
  const known = [...LABELS, ...COMMON.map((it) => (it.key === "level" && places ? { ...it, more: true } : it))];
  const own = new Set(notes.flatMap((it) => Object.keys(it.note.place ?? {})));
  return [
    ...known,
    ...[...own]
      .filter((key) => !NEVER.has(key) && !known.some((it) => it.key === key))
      .sort()
      .map((key) => ({ key, name: nameOf(key), of: saidOf(key), more: true })),
  ];
}

export const isLabel = ({ key }: Field) => LABELS.some((it) => it.key === key);

/** Whether it says something: not if all the notes have the same, or nearly each has another. */
export function helps({ of }: Field, notes: Listed[]): boolean {
  const values = valuesOf(notes, of).filter((it) => it.key);
  const known = values.reduce((sum, it) => sum + it.notes.length, 0);
  return values.length > 1 && values.length * 2 <= known;
}
