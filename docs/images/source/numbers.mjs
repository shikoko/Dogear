// What the made-up projects' statistics count, and the test plan on Home. The shapes are the ones in src/api.ts and
// src/planApi.ts.
import { NOW, noting } from "./made-up.mjs";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const iso = (time) => new Date(time).toISOString();

// It looks picked at random, and is the same each time.
let seed = 11;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/** A note that was fixed `daysAgo`, with how long each try was with Claude and then waited for you, in minutes. */
function counted(daysAgo, tries) {
  let time = NOW - daysAgo * DAY - (60 + random() * 200) * MINUTE;
  const at = iso(time);
  const moved = [];
  const move = (to, minutes) => moved.push({ to, at: iso((time += minutes * MINUTE)) });
  for (const [claude, check] of tries) {
    move("claude", moved.length ? 0 : 5);
    move("check", claude);
    time += check * MINUTE;
  }
  move("fixed", 0);
  return { project: "Lantern Town", at, fixedAt: iso(time), tries: tries.length, moved };
}

function tries() {
  const luck = random();
  const count = luck < 0.74 ? 1 : luck < 0.93 ? 2 : luck < 0.985 ? 3 : 4;
  return Array.from({ length: count }, () => [8 + random() * 50, 5 + random() ** 2 * 200]);
}

/** Nearly a year of it, with fewer at weekends and more towards the end. */
const year = Array.from({ length: 330 }, (_, daysAgo) => {
  const weekend = [0, 6].includes(new Date(NOW - daysAgo * DAY).getUTCDay());
  const none = daysAgo > 2 && random() < (weekend ? 0.55 : 0.28) + daysAgo / 520;
  const count = none ? 0 : 1 + Math.floor(random() * random() * 13);
  return Array.from({ length: count }, () => counted(daysAgo + 0.2, tries()));
}).flat();

/** The one that's fixed and still there was the quickest. */
const kept = noting.find(({ note }) => note.status === "fixed");
const start = new Date(kept.note.at).getTime();
const quickest = {
  project: kept.project,
  at: kept.note.at,
  fixedAt: iso(start + 12 * MINUTE),
  tries: 1,
  moved: [["claude", 1], ["check", 9], ["fixed", 12]].map(([to, minutes]) => ({ to, at: iso(start + minutes * MINUTE) })),
};

export const numbers = [quickest, ...year];

const step = (nth) => ({ key: `${nth}`, kind: "step", text: "Walk to the well in the rain", title: "", commands: [], parts: [], note: "", turn: 0, of: 0, again: "", was: [], asks: "", only: null });
const section = (from, to) => ({ name: "", about: "", steps: Array.from({ length: to - from }, (_, nth) => step(from + nth)) });

/** Half done, with something wrong at one step. */
export const plan = {
  project: "Lantern Town",
  name: "rainy-evenings",
  file: "rainy-evenings.md",
  at: iso(NOW - 32 * MINUTE),
  title: "Rainy evenings",
  branch: "feature/rainy-evenings",
  version: "0.4.12",
  sections: [section(0, 2), section(2, 9), section(9, 13)],
  on: "7",
  answers: Object.fromEntries(Array.from({ length: 7 }, (_, nth) => [`${nth}`, { verdict: nth === 5 ? "wrong" : "done" }])),
  before: {},
  unreadable: "",
};
