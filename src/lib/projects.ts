import type { Listed, Settings } from "../api";
import type { Plan } from "../planApi";
import { appName } from "./details";
import { inWords } from "./names";
import { keyOf, left } from "./plans";

export interface Project {
  /** Its folder's name, which never changes. */
  folder: string;
  /** What you call it. */
  name: string;
  /** How many of its notes you have to check. */
  check: number;
}

/** Every project there is, by name: one can have only an app so far, or only a plan. */
export function projectsOf({ apps, names }: Settings, notes: Listed[], plans: Plan[]): Project[] {
  const folders = new Set([...apps, ...notes, ...plans].map((it) => it.project));
  return [...folders]
    .map((folder) => ({
      folder,
      name: names[folder] ?? folder,
      check: notes.filter((it) => it.project === folder && it.note.status === "check").length,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** What to suggest when you name a project: what most of its windows said, if it's only called after a program. */
export function suggestedName({ folder, name }: Project, notes: Listed[]): string {
  if (name !== folder) return name;
  const said = new Map<string, number>();
  for (const it of notes) {
    if (it.project !== folder) continue;
    const own = appName(it, name);
    if (own !== folder) said.set(own, (said.get(own) ?? 0) + 1);
  }
  const most = [...said].sort(([, a], [, b]) => b - a)[0]?.[0];
  return most ? inWords(most) : name;
}

/** How many plans the sidebar has room for. The page of each one has the others. */
const ROOM = 3;

/** The plans to list, the newest first: each project's newest, others with steps left, and the one that's open. */
export function listedPlans(plans: Plan[], open: string | null): Plan[] {
  const newest = plans.filter((plan, at) => plans.findIndex((it) => it.project === plan.project) === at);
  const going = plans.filter((plan) => !newest.includes(plan) && left(plan) > 0).slice(0, Math.max(0, ROOM - newest.length));
  return plans.filter((plan) => newest.includes(plan) || going.includes(plan) || keyOf(plan) === open);
}
