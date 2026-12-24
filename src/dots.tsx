import type { Status } from "./api";

// Pictures made of little lights, as in Mathom. In a row, # is lit, + is lit in yellow, o is half lit, . is off, and a
// space is nothing.

interface Props {
  rows: string[];
  /** How wide one light and the gap after it are, in pixels. */
  size: number;
  className?: string;
  /** What it says, if it isn't only decoration. */
  label?: string;
}

const LIT: Record<string, string> = { "#": "lit", "+": "lit yellow", o: "lit half", ".": "off" };

function Dots({ rows, size, className = "", label }: Props) {
  const width = rows[0]?.length ?? 0;
  return (
    <svg
      className={`dots ${className}`}
      width={width * size}
      height={rows.length * size}
      viewBox={`0 0 ${width * 3} ${rows.length * 3}`}
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
    >
      {rows.flatMap((row, y) =>
        [...row].map(
          (light, x) =>
            LIT[light] && (
              <rect key={`${x},${y}`} className={LIT[light]} x={x * 3 + 0.3} y={y * 3 + 0.3} width="2.4" height="2.4" rx="0.5" />
            ),
        ),
      )}
    </svg>
  );
}

const STATUS: Record<Status, string[]> = {
  // A spark, a turning ring, an eye and a tick.
  new: ["...#...", "...#...", "..###..", "#######", "..###..", "...#...", "...#..."],
  claude: ["..####.", ".....##", "o.....#", "o.....#", "o.....#", "oo...##", ".ooooo."],
  check: [".......", "..###..", ".#...#.", "#..#..#", ".#...#.", "..###..", "......."],
  fixed: [".......", "......#", ".....##", "#...##.", "##.##..", ".###...", "..#...."],
};

export const StatusDots = ({ status }: { status: Status }) => (
  <Dots rows={STATUS[status]} size={2.6} className={`status-${status}`} />
);

export const ImageDots = () => (
  <Dots rows={["#######", "#     #", "#   # #", "# #   #", "#######", "#######"]} size={2.2} className="image" />
);

export const VideoDots = () => (
  <Dots rows={["##    ", "####  ", "######", "######", "####  ", "##    "]} size={2.2} className="video" />
);

/** Dogear's name, with the folded corner after it. */
export const Wordmark = () => (
  <Dots
    rows={[
      "####...###...####.#####..###..####..+++",
      "#...#.#...#.#.....#.....#...#.#...#..++",
      "#...#.#...#.#.....#.....#...#.#...#...+",
      "#...#.#...#.#..##.####..#####.####.....",
      "#...#.#...#.#...#.#.....#...#.#.#......",
      "#...#.#...#.#...#.#.....#...#.#..#.....",
      "####...###...####.#####.#...#.#...#....",
    ]}
    size={2.9}
    className="wordmark"
    label="Dogear"
  />
);

/** Marks what's chosen: a bracket of lights in each corner of what holds it, which needs `position: relative`. */
export const Corners = () => (
  <span className="corners" aria-hidden="true">
    <i />
    <i />
    <i />
    <i />
  </span>
);
