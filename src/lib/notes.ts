import type { Listed, Status } from "../api";
import { versionOf } from "./version";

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

/** Each project's new notes, leaving out the ones that can't be read. */
export function newByProject(notes: Listed[]): [string, Listed[]][] {
  const found = new Map<string, Listed[]>();
  for (const it of notes) {
    if (it.note.status === "new" && !it.unreadable) found.set(it.project, [...(found.get(it.project) ?? []), it]);
  }
  return [...found].sort(([a], [b]) => a.localeCompare(b));
}

/** What you paste to Claude: your words, the version you saw it in, and where the rest is. */
export function forClaude(notes: Listed[]): string {
  const about = "note.md says where the pictures are and what to do when it's fixed.";
  const [first, ...others] = notes.map((it) => `${inWords(it)}\n${inFolder(it, "note.md")}`);
  if (others.length === 0) return `Please fix this, which I noted with Dogear:\n\n${first ?? ""}\n\nStart with that file: ${about}`;
  const list = [first, ...others].map((words, index) => `${index + 1}. ${words}`).join("\n\n");
  return `Please fix these ${notes.length} things, which I noted with Dogear:\n\n${list}\n\nStart each one with its file: ${about}`;
}

/** What you said, then and later. */
const inWords = (it: Listed) =>
  [`"${it.note.text}"${seenIn(it)}`, ...(it.note.added ?? []).map(({ text }) => `Added later: "${text}"`)].join("\n");

function seenIn({ note }: Listed): string {
  const version = versionOf(note);
  return version && ` (seen in version ${version})`;
}

/** Windows' kind of path if the folder has one. */
export function inFolder({ folder }: Listed, file: string): string {
  const slash = folder.includes("\\") ? "\\" : "/";
  return [folder, ...file.split("/")].join(slash);
}

/** "frames/03-7.1s-before.jpg" was showing 7.1 seconds before the shortcut, so it gives -7.1. */
export function secondsFrom(frame: string): number | null {
  const found = /-(\d+(?:\.\d+)?)s-(before|after)/.exec(frame);
  if (!found) return null;
  const seconds = Number(found[1]);
  return found[2] === "before" && seconds > 0 ? -seconds : seconds;
}

/** When a note was made, short enough for the list: the time today, the day before that. */
export function when(at: string, now = new Date()): string {
  const made = new Date(at);
  if (Number.isNaN(made.getTime())) return "";
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (made >= midnight) return made.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  if (made >= yesterday) return "Yesterday";
  return day(made, now);
}

/** "24 Jan", with the year if it's another one. */
function day(date: Date, now: Date): string {
  const year = date.getFullYear() === now.getFullYear() ? undefined : "numeric";
  return date.toLocaleDateString([], { day: "numeric", month: "short", year });
}

/** How many days a note stays after you marked it fixed. Then it goes to the Recycle Bin (old_notes.rs). */
export const KEPT_DAYS = 30;

/** The day a fixed note goes. Empty for one that stays. */
export function keptUntil({ status, fixedAt }: Listed["note"], now = new Date()): string {
  const fixed = new Date(status === "fixed" && fixedAt ? fixedAt : NaN);
  return Number.isNaN(fixed.getTime()) ? "" : day(new Date(fixed.getTime() + KEPT_DAYS * 86_400_000), now);
}

/** When something was last used: "5 minutes ago" within the hour, or else as `when` says it. */
export function ago(at: string, now = new Date()): string {
  const minutes = Math.floor((now.getTime() - new Date(at).getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return minutes === 1 ? "1 minute ago" : `${minutes} minutes ago`;
  const said = when(at, now);
  return said === "Yesterday" ? "yesterday" : /:/.test(said) ? `at ${said}` : `on ${said}`;
}
