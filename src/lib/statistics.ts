import type { Fixed, Listed, Status } from "../api";

const DAY = 86_400_000;

const time = (at: string) => new Date(at).getTime();
const midnight = (day: Date, more = 0) => new Date(day.getFullYear(), day.getMonth(), day.getDate() + more);

/** The same for every moment of a day, here where you are. */
export const dayOf = (at: string | Date) => {
  const day = new Date(at);
  return `${day.getFullYear()}-${day.getMonth() + 1}-${day.getDate()}`;
};

/** What was fixed in the last `days` days, with today as one of them. Null for all of it. */
export function lately(fixed: Fixed[], days: number | null, now = new Date()): Fixed[] {
  if (days === null) return fixed;
  const from = midnight(now, 1 - days).getTime();
  return fixed.filter((it) => time(it.fixedAt) >= from);
}

/** How many there were a day, from the first one on: 3.1. */
export function perDay(fixed: Fixed[], days: number | null, now = new Date()): number {
  const first = Math.min(...fixed.map((it) => time(it.fixedAt)));
  // Rounded, as a day in spring has 23 hours and one in autumn 25.
  const since = Math.round((midnight(now).getTime() - midnight(new Date(first)).getTime()) / DAY) + 1;
  return fixed.length / Math.max(1, Math.min(since, days ?? since));
}

export function median(all: number[]): number | null {
  const sorted = [...all].sort((a, b) => a - b);
  const [low, high] = [sorted[Math.floor((sorted.length - 1) / 2)], sorted[Math.floor(sorted.length / 2)]];
  return low === undefined || high === undefined ? null : (low + high) / 2;
}

/** From when you made it to when you marked it fixed, in milliseconds. */
export const tookOf = (it: Fixed) => Math.max(0, time(it.fixedAt) - time(it.at));

/** How many notes were fixed with one fix, with two, with three, and with more. */
export const byTries = (fixed: Fixed[]) =>
  [1, 2, 3, 4].map((tries) => fixed.filter((it) => Math.min(it.tries, 4) === tries).length);

/** How long it was with Claude, and how long it waited for you, over all its tries. Null if Dogear didn't see it all. */
export function waitsOf({ moved }: Fixed): { claude: number; check: number } | null {
  const waits = { claude: 0, check: 0 };
  let from: { to: Status; at: string } | undefined;
  for (const move of moved) {
    if (from?.to === "claude" || from?.to === "check") waits[from.to] += Math.max(0, time(move.at) - time(from.at));
    from = move;
  }
  const whole = moved[0]?.to === "claude" && moved.some(({ to }) => to === "check") && moved.at(-1)?.to === "fixed";
  return whole ? waits : null;
}

/** The two longest parts of a time: 1 h 40 min. */
export function parts(ms: number): [number, string][] {
  const minutes = Math.max(1, Math.round(ms / 60_000));
  const [hours, days] = [Math.floor(minutes / 60), Math.floor(minutes / 1440)];
  const all: [number, string][] =
    days > 0 ? [[days, days === 1 ? "day" : "days"], [hours % 24, "h"]] : hours > 0 ? [[hours, "h"], [minutes % 60, "min"]] : [[minutes, "min"]];
  return all.filter(([count]) => count > 0);
}

export const inWords = (ms: number) => parts(ms).map(([count, unit]) => `${count} ${unit}`).join(" ");

export interface Day {
  date: Date;
  fixed: number;
  /** From 0 for none to 4 for a day like the best one. */
  level: number;
}

/** One is the darkest green, and as many as on the best day the brightest. The root is so that one very good day doesn't
    leave all the others dark. */
function levelOf(fixed: number, best: number): number {
  if (fixed === 0) return 0;
  return fixed === best ? 4 : 1 + Math.round(3 * Math.sqrt((fixed - 1) / (best - 1)));
}

/** The last `weeks` weeks up to today, each from Monday. */
export function calendar(fixed: Fixed[], weeks: number, now = new Date()): Day[][] {
  const counts = new Map<string, number>();
  for (const { fixedAt } of fixed) counts.set(dayOf(fixedAt), (counts.get(dayOf(fixedAt)) ?? 0) + 1);
  const today = (now.getDay() + 6) % 7;
  const days = Array.from({ length: (weeks - 1) * 7 + today + 1 }, (_, index) => {
    const date = midnight(now, index - (weeks - 1) * 7 - today);
    return { date, fixed: counts.get(dayOf(date)) ?? 0 };
  });
  const best = Math.max(...days.map((it) => it.fixed));
  const all = days.map((it) => ({ ...it, level: levelOf(it.fixed, best) }));
  return Array.from({ length: weeks }, (_, week) => all.slice(week * 7, week * 7 + 7));
}

export interface Best {
  name: string;
  fixed: Fixed;
  /** Undefined if you've deleted it. */
  note: Listed | undefined;
}

/** The note that was fixed the quickest, and the one that took the most tries. */
export function records(fixed: Fixed[], notes: Listed[]): Best[] {
  const best = (more: (it: Fixed) => number) => fixed.reduce<Fixed | undefined>((a, b) => (a && more(a) >= more(b) ? a : b), undefined);
  const noteOf = ({ at }: Fixed) => notes.find((it) => it.note.at === at);
  const quickest = best((it) => -tookOf(it));
  const hardest = best((it) => it.tries);
  const found: Best[] = [];
  if (quickest) found.push({ name: `Quickest: ${inWords(tookOf(quickest))}`, fixed: quickest, note: noteOf(quickest) });
  if (hardest && hardest.tries > 1) found.push({ name: `Most tries: ${hardest.tries}`, fixed: hardest, note: noteOf(hardest) });
  return found;
}
