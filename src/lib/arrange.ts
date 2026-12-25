// Which notes are listed, in which groups and in which order.
import type { Listed, Status } from "../api";
import { type Field, isLabel } from "./facts";
import { kindOf, type Kind, plain, valuesOf } from "./labels";
import { GROUPS } from "./notes";

/** What to look for, by the field's key: any of these. Nothing for a field that doesn't matter. */
export type Wanted = Record<string, string[]>;

export type Sort = "newest" | "oldest" | "tries";
export const SORTS: { sort: Sort; name: string }[] = [
  { sort: "newest", name: "Newest first" },
  { sort: "oldest", name: "Oldest first" },
  { sort: "tries", name: "Most tries first" },
];

/** The field's key, or "status". */
export type By = string;

export interface Group {
  key: string;
  name: string;
  notes: Listed[];
  status?: Status;
  kind?: Kind | undefined;
  /** It's a part of the app, so it can have another name. */
  part?: string;
}

/** The notes with everything you look for. `but` is a field that doesn't count. */
export const fitting = (notes: Listed[], wanted: Wanted, fields: Field[], but?: Field) =>
  notes.filter((it) =>
    fields.every((field) => {
      const any = wanted[field.key] ?? [];
      return field === but || any.length === 0 || any.includes(plain(field.of(it.note)));
    }),
  );

/** Without what no note has any more, or it would hide them all and nothing would show why. */
export function stillThere(wanted: Wanted, fields: Field[], notes: Listed[]): Wanted {
  const left: Wanted = {};
  for (const field of fields) {
    const there = new Set(notes.map((it) => plain(field.of(it.note))));
    const values = (wanted[field.key] ?? []).filter((it) => there.has(it));
    if (values.length > 0) left[field.key] = values;
  }
  return left;
}

/** One more thing to look for, or one less. */
export function switched(wanted: Wanted, field: string, value: string): Wanted {
  const { [field]: now = [], ...others } = wanted;
  const next = now.includes(value) ? now.filter((it) => it !== value) : [...now, value];
  return next.length > 0 ? { ...others, [field]: next } : others;
}

const made = (it: Listed) => new Date(it.note.at).getTime() || 0;
const tries = (it: Listed) => it.note.stillWrong?.length ?? 0;

export function sorted(notes: Listed[], sort: Sort): Listed[] {
  const newest = [...notes].sort((a, b) => made(b) - made(a));
  if (sort === "oldest") return newest.reverse();
  return sort === "tries" ? newest.sort((a, b) => tries(b) - tries(a)) : newest;
}

/** What a group of notes without it is called. */
export const without = (field: Field) => (isLabel(field) ? "No label yet" : "Not known");

/** What the notes are in groups by. Nothing for their status, and also if none of them has it. */
export const groupsBy = (by: By, fields: Field[], notes: Listed[]) =>
  fields.find((it) => it.key === by && (isLabel(it) || notes.some(({ note }) => it.of(note))));

/** In groups, leaving out the empty ones. Without a field, by where they stand. */
export function grouped(notes: Listed[], field: Field | undefined, sort: Sort): Group[] {
  const inOrder = sorted(notes, sort);
  if (!field) {
    return GROUPS.map(({ status, name }) => ({
      key: status,
      name,
      status,
      notes: inOrder.filter((it) => it.note.status === status),
    })).filter((group) => group.notes.length > 0);
  }
  const groups = valuesOf(inOrder, field.of).map(({ key, words, notes }) => ({
    key,
    name: words || without(field),
    notes,
    ...(field.key === "kind" && notes[0] && { kind: kindOf(notes[0].note) }),
    ...(field.key === "part" && key && { part: words }),
  }));
  // The app's own way of writing versions can be any, but the newest one has the newest notes.
  const newest = (group: Group) => (group.key ? Math.max(...group.notes.map(made)) : -1);
  return field.key === "version" ? groups.sort((a, b) => newest(b) - newest(a)) : groups;
}
