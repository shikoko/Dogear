import type { Listed } from "../api";

type Note = Listed["note"];

/** Every kind of note there is, in the order you choose from. The same ones as in labels.rs. */
export const KINDS = ["look", "movement", "behaviour", "speed", "crash", "sound", "text", "idea"] as const;
export type Kind = (typeof KINDS)[number];

export const capital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);

/** Nothing for a kind there isn't: the file can have any word in it. */
export const kindOf = ({ kind }: Note): Kind | undefined => KINDS.find((it) => it === kind?.trim().toLowerCase());
export const partOf = ({ part }: Note) => capital((part ?? "").trim());

/** The same for "Street lamp" and "street-lamps", as in labels.rs. Dots stay, so that versions aren't mixed up. */
export const plain = (words: string) =>
  words
    .toLowerCase()
    .split(/[^\p{L}\p{N}.]+/u)
    .map((word) => word.replace(/s+$/, ""))
    .join("");

/** Something that notes have in common, and which ones. */
export interface Value {
  /** What tells it apart. Empty for the notes that don't have it. */
  key: string;
  /** How most of them write it. */
  words: string;
  notes: Listed[];
}

/** What a set of notes has, the most common first, and the notes with nothing last. */
export function valuesOf(notes: Listed[], of: (note: Note) => string): Value[] {
  const found = new Map<string, { notes: Listed[]; words: Map<string, number> }>();
  for (const listed of notes) {
    const said = of(listed.note);
    const value = found.get(plain(said)) ?? { notes: [], words: new Map<string, number>() };
    value.notes.push(listed);
    value.words.set(said, (value.words.get(said) ?? 0) + 1);
    found.set(plain(said), value);
  }
  return [...found]
    .map(([key, { notes, words }]) => ({ key, notes, words: [...words].sort(([, a], [, b]) => b - a)[0]?.[0] ?? "" }))
    .sort((a, b) => Number(!a.key) - Number(!b.key) || b.notes.length - a.notes.length || a.words.localeCompare(b.words));
}

/** The parts of the app that its notes are about, the most common first. */
export const partsOf = (notes: Listed[]) =>
  valuesOf(notes, partOf)
    .filter((it) => it.key)
    .map((it) => it.words);
