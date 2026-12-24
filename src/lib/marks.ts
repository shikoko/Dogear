/** Across and down the picture, from 0 to 1. */
export type Spot = [number, number];

/** A circle fills the box between its two corners. An arrow points at `to`. The same as in marks.rs. */
export interface Mark {
  shape: "circle" | "arrow";
  from: Spot;
  to: Spot;
}

/** How wide and tall a picture is. */
export type Size = [number, number];

// As in marks.rs, which draws them on the saved picture: for one whose longest side is 1600.
const LINE = 10;
const EDGE = 18;
const HEAD = 70;
const OPEN = 0.6;

const unitOf = ([width, height]: Size) => Math.max(width, height) / 1600;

/** How wide the line and its dark edge are on this picture. */
export const widths = (size: Size) => ({ line: LINE * unitOf(size), edge: EDGE * unitOf(size) });

/** The mark as the path of an SVG that measures the same as the picture. */
export function pathOf({ shape, from, to }: Mark, size: Size): string {
  const [x0, y0] = [from[0] * size[0], from[1] * size[1]];
  const [x1, y1] = [to[0] * size[0], to[1] * size[1]];
  if (shape === "circle") {
    const [rx, ry] = [Math.abs(x1 - x0) / 2, Math.abs(y1 - y0) / 2];
    const [left, right, y] = [Math.min(x0, x1), Math.max(x0, x1), (y0 + y1) / 2];
    return `M${left} ${y}A${rx} ${ry} 0 1 1 ${right} ${y}A${rx} ${ry} 0 1 1 ${left} ${y}Z`;
  }
  const head = Math.min(HEAD * unitOf(size), Math.hypot(x1 - x0, y1 - y0) * 0.6);
  const turn = Math.atan2(y1 - y0, x1 - x0);
  const side = (by: number) => `${x1 - head * Math.cos(turn + by)} ${y1 - head * Math.sin(turn + by)}`;
  return `M${x0} ${y0}L${x1} ${y1}M${side(OPEN)}L${x1} ${y1}L${side(-OPEN)}`;
}

/** Where the picture goes in a small box to show what's drawn on it: larger if that helps, and never leaving a gap. */
export function closeUp(marks: Mark[], size: Size, box: Size): { left: number; top: number; width: number; height: number } {
  const fill = Math.max(box[0] / size[0], box[1] / size[1]);
  const place = (scale: number, middle: Spot) => {
    const [width, height] = [size[0] * scale, size[1] * scale];
    const within = (start: number, room: number, side: number) => Math.min(0, Math.max(room - side, start));
    return {
      left: within(box[0] / 2 - middle[0] * width, box[0], width),
      top: within(box[1] / 2 - middle[1] * height, box[1], height),
      width,
      height,
    };
  };
  if (marks.length === 0) return place(fill, [0.5, 0.5]);
  const across = marks.flatMap(({ from, to }) => [from[0], to[0]]);
  const down = marks.flatMap(({ from, to }) => [from[1], to[1]]);
  const [left, right] = [Math.min(...across), Math.max(...across)];
  const [top, bottom] = [Math.min(...down), Math.max(...down)];
  // The labels cover the top and the bottom of the box.
  const room = Math.min((box[0] * 0.75) / ((right - left) * size[0]), (box[1] * 0.42) / ((bottom - top) * size[1]));
  return place(Math.min(Math.max(room, fill), fill * 2.5), [(left + right) / 2, (top + bottom) / 2]);
}

/** A click isn't a mark. `least` is in pixels on the screen. */
export const isDrawn = ({ from, to }: Mark, shown: Size, least = 8) =>
  Math.hypot((to[0] - from[0]) * shown[0], (to[1] - from[1]) * shown[1]) >= least;
