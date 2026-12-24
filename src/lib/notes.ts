import type { Listed, Status } from "../api";

/** The groups, in the order they're listed: what needs you comes first. */
export const GROUPS: { status: Status; name: string }[] = [
  { status: "check", name: "Check this" },
  { status: "claude", name: "With Claude" },
  { status: "new", name: "New" },
  { status: "fixed", name: "Fixed" },
];

/** Which notes to show: null for all of them. */
export interface Filter {
  status: Status | null;
  project: string | null;
}

export const keyOf = (note: Listed) => `${note.project}/${note.id}`;

export const shown = (notes: Listed[], { status, project }: Filter) =>
  notes.filter((it) => (!status || it.note.status === status) && (!project || it.project === project));

/** Shown notes by group, leaving out the empty groups. */
export function grouped(notes: Listed[]) {
  return GROUPS.map((group) => ({ ...group, notes: notes.filter((it) => it.note.status === group.status) })).filter(
    (group) => group.notes.length > 0,
  );
}

/** Each project, with how many of its notes aren't fixed yet. */
export function projects(notes: Listed[]): [string, number][] {
  const open = new Map<string, number>();
  for (const { project, note } of notes) {
    open.set(project, (open.get(project) ?? 0) + (note.status === "fixed" ? 0 : 1));
  }
  return [...open].sort(([a], [b]) => a.localeCompare(b));
}

/** What you paste to Claude. note.md says the rest. */
export function forClaude(note: Listed): string {
  return `Please fix what this note from Dogear describes. Start with ${inFolder(note, "note.md")}, which says where the pictures are and what to do when it's fixed.`;
}

/** Windows' kind of path if the folder has one. */
export function inFolder({ folder }: Listed, file: string): string {
  const slash = folder.includes("\\") ? "\\" : "/";
  return [folder, ...file.split("/")].join(slash);
}

/** "frames/03-7.1s-before.jpg" was showing 7.1 seconds before the shortcut. */
export function secondsBefore(frame: string): number | null {
  const found = /-(\d+(?:\.\d+)?)s-before/.exec(frame);
  return found ? Number(found[1]) : null;
}

/** A video keeps its picture too, so the clip decides. Null for a note with only words. */
export function kindOf({ note }: Listed): "video" | "image" | null {
  if (note.clip || note.clipSeconds > 0) return "video";
  return note.picture ? "image" : null;
}

/** When a note was made, short enough for the list: the time today, the day before that. */
export function when(at: string, now = new Date()): string {
  const made = new Date(at);
  if (Number.isNaN(made.getTime())) return "";
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (made >= midnight) return made.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  if (made >= yesterday) return "Yesterday";
  const year = made.getFullYear() === now.getFullYear() ? undefined : "numeric";
  return made.toLocaleDateString([], { day: "numeric", month: "short", year });
}
