/** Asleep when there's nothing for you to do, awake when there's nothing to see, waiting with its tail up when it's your
 *  turn, and happy when you just did something. */
export type Mood = "asleep" | "awake" | "waiting" | "happy";

// The dog from Dogear's icon (tools/icons/grids.mjs), lying down. The lights are the ones in dots.tsx, but here a full
// stop is nothing, so that the drawing can be seen.
const DOG = [
  "..................................................",
  "........##########................................",
  "......##############..............................",
  "....##################............................",
  "..####################++..........................",
  ".#####.############.+++++.........................",
  ".####.##############.++++.........................",
  ".####.##############.++++.........................",
  ".####.##############.++++.........................",
  ".####.##############.++++.........................",
  ".####.###..####..###.++++.........................",
  ".####.###..####..###.++++.........................",
  ".####.###..####..###.++++.........................",
  ".####.##############.++++...ooooooooooooo.........",
  ".####.##############.++++..oooooooooooooooo.......",
  ".####.##############.++++..ooooooooooooooooo......",
  ".####.####......####.++++..ooooooooo..ooooooo.....",
  ".####.####......####.++++..oooooooo.ooooooooo.....",
  ".###..#####....#####..+++..ooooooo.ooooooooooo....",
  ".##...######..######...++..ooooooo.ooooooooooo....",
  ".......############.........oooooo.ooooooooooo....",
  ".#####.############.#####...oooooo.ooooooooooo....",
  "#######.##########.#######..ooo...oooooooooooo....",
  "##.#.##..########..##.#.##..oo.oooooooooooooo.....",
  "##.#.##...######...##.#.##..oo.oooooooooooooo.....",
];

/** Goes over the dog at `x` and `y`, full stops too. */
interface Part {
  x: number;
  y: number;
  rows: string[];
}

const CLOSED: Part = { x: 8, y: 10, rows: ["##########", ".##.##.##.", "#..####..#"] };
const SMILING: Part = { x: 8, y: 10, rows: ["##########", "#..####..#", ".##.##.##."] };

const TAIL_DOWN: Part = { x: 45, y: 21, rows: ["ooo..", "oooo.", "ooooo", "ooooo"] };
const TAIL_UP: Part = {
  x: 42,
  y: 7,
  rows: [".....oo.", ".....ooo", ".....ooo", "....ooo.", "....ooo.", "...ooo..", "..oooo..", "ooooo...", "oooo...."],
};
const TAIL_BACK: Part = {
  x: 42,
  y: 6,
  rows: ["..oo....", "..ooo...", "..ooo...", "...ooo..", "...ooo..", "...ooo..", "...ooo..", "..oooo..", "ooooo...", "oooo...."],
};

/** Its face is turned to the right, where the tick is. */
const LOOKING: Part = {
  x: 6,
  y: 10,
  rows: [
    "#####..####..#",
    "#####..####..#",
    "#####..####..#",
    "##############",
    "##############",
    "##############",
    "#####......###",
    "#####......###",
    "######....####",
    "#######..#####",
  ],
};

const Z: Part[] = [
  { x: 29, y: 8, rows: ["###", ".#.", "###"] },
  { x: 34, y: 4, rows: ["####", "..#.", ".#..", "####"] },
  { x: 40, y: 0, rows: ["#####", "...#.", "..#..", ".#...", "#####"] },
];

function withParts(...parts: Part[]): string[] {
  const rows = [...DOG];
  for (const { x, y, rows: over } of parts) {
    over.forEach((lights, down) => {
      const row = rows[y + down] ?? "";
      rows[y + down] = row.slice(0, x) + lights + row.slice(x + lights.length);
    });
  }
  return rows.map((row) => row.replaceAll(".", " "));
}

/** A picture, for how long it shows in milliseconds, and how many lights the dog is off the ground. */
export interface Beat {
  rows: string[];
  ms: number;
  up?: number;
}

const beats = (ms: number, ...pictures: string[][]): Beat[] => pictures.map((rows) => ({ rows, ms }));

/** The tail goes back and forth twice, then rests. */
function wagging(...parts: Part[]): Beat[] {
  const [up, back] = [withParts(TAIL_UP, ...parts), withParts(TAIL_BACK, ...parts)];
  return [...beats(350, up, back, up, back), { rows: up, ms: 2800 }];
}

const asleep = (letters: number) => withParts(TAIL_DOWN, CLOSED, ...Z.slice(0, letters));

/** What each mood goes through. The first is the one to show when nothing should move. */
export const MOODS: Record<Mood, Beat[]> = {
  asleep: [...beats(1400, asleep(3)), ...beats(700, asleep(0), asleep(1), asleep(2))],
  awake: beats(350, withParts(TAIL_DOWN)),
  waiting: wagging(),
  happy: wagging(SMILING),
};

const [SMILES, WAGS] = [withParts(TAIL_UP, SMILING), withParts(TAIL_BACK, SMILING)];

/** A high hop and a low one: how many lights off the ground, and for how long. */
const HOPS = [
  [0, 50],
  [1, 50],
  [3, 50],
  [4, 100],
  [3, 50],
  [1, 50],
  [0, 150],
  [1, 50],
  [2, 100],
  [1, 50],
] as const;

/** It looks at the tick while that draws itself, hops when its light gets there (wall.css), and wags fast for a while. */
export const WATCHES: Beat[] = [
  ...beats(250, withParts(TAIL_DOWN)),
  ...beats(100, withParts(TAIL_DOWN, CLOSED)),
  ...beats(800, withParts(TAIL_DOWN, LOOKING)),
  ...HOPS.map(([up, ms], at) => ({ rows: at % 4 < 2 ? SMILES : WAGS, up, ms })),
  ...Array.from({ length: 12 }, (_, at) => ({ rows: at % 2 ? WAGS : SMILES, ms: 150 })),
];
