import { memo, useEffect, useState } from "react";
import { Dots } from "./dots";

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

const times = (count: number, picture: string[]) => Array<string[]>(count).fill(picture);

/** The tail goes back and forth twice, then rests. */
function wagging(...parts: Part[]): string[][] {
  const [up, back] = [withParts(TAIL_UP, ...parts), withParts(TAIL_BACK, ...parts)];
  return [up, back, up, back, ...times(8, up)];
}

/** What each mood goes through, one picture a beat. The first is the one to show when nothing should move. */
const MOODS: Record<Mood, string[][]> = {
  asleep: [3, 3, 3, 3, 0, 0, 1, 1, 2, 2].map((count) => withParts(TAIL_DOWN, CLOSED, ...Z.slice(0, count))),
  awake: [withParts(TAIL_DOWN)],
  waiting: wagging(),
  happy: wagging(SMILING),
};
const BEAT = 350;

const Picture = memo(Dots);

/** The dog, made of lights. It only moves in the window you're using, so it takes nothing from a game in front of it. */
export function Dog({ mood }: { mood: Mood }) {
  const [beat, setBeat] = useState(0);
  const pictures = MOODS[mood];

  useEffect(() => {
    if (pictures.length < 2) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    const timer = setInterval(() => {
      setBeat((it) => (document.hasFocus() && !still.matches ? (it + 1) % pictures.length : 0));
    }, BEAT);
    return () => clearInterval(timer);
  }, [pictures]);

  // An even number of pixels for each light keeps them all sharp on a screen at 150%.
  return <Picture rows={pictures[beat] ?? DOG} size={6} className="dog" />;
}
