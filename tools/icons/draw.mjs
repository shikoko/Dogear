// Draws Dogear's icon, and writes it to src-tauri/icons at every size Windows shows it:
//
//   node tools/icons/draw.mjs
//
// It's made of whole pixels. Shrinking one big picture would blur them, so each size has its own number of pixels for a
// square, and the sizes that need it have their own drawing (grids.mjs).
import { mkdirSync, writeFileSync } from "node:fs";
import { icns, ico, png } from "./files.mjs";
import { COLOURS, DOTS, SIZES, TILE } from "./grids.mjs";

const out = new URL("../../src-tauri/icons/", import.meta.url);

/** How round the tile's corners are, as a part of its width. */
const ROUND = 0.2;
/** Each pixel at the edge is looked at in this many places across and down, for a smooth corner. */
const LOOKS = 8;

const rgb = (colour) => [1, 3, 5].map((at) => parseInt(colour.slice(at, at + 2), 16));

/** How much of a pixel the tile covers, from 0 to 1. */
function covered(x, y, size) {
  const round = size * ROUND;
  let inside = 0;
  for (let n = 0; n < LOOKS * LOOKS; n++) {
    const [px, py] = [x + ((n % LOOKS) + 0.5) / LOOKS, y + (Math.floor(n / LOOKS) + 0.5) / LOOKS];
    const dx = Math.max(round - px, px - (size - round), 0);
    const dy = Math.max(round - py, py - (size - round), 0);
    if (Math.hypot(dx, dy) <= round) inside++;
  }
  return inside / (LOOKS * LOOKS);
}

/** The squares of the icon at `size`, as [x, y, width, colour]. */
function squares(size) {
  const [grid, cell] = SIZES[size] ?? [DOTS.grid, (size * DOTS.cell) / DOTS.size];
  const gap = SIZES[size] ? 0 : (size * DOTS.gap) / DOTS.size;
  const start = Math.floor((size - grid.length * cell + gap) / 2);
  return grid.flatMap((row, y) =>
    [...row].flatMap((c, x) => (COLOURS[c] ? [[start + x * cell, start + y * cell, cell - gap, COLOURS[c]]] : [])),
  );
}

function draw(size) {
  const pixels = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) pixels.set([...rgb(TILE), Math.round(covered(x, y, size) * 255)], (y * size + x) * 4);
  }
  for (const [left, top, width, colour] of squares(size)) {
    for (let y = Math.round(top); y < Math.round(top + width); y++) {
      for (let x = Math.round(left); x < Math.round(left + width); x++) pixels.set(rgb(colour), (y * size + x) * 4);
    }
  }
  return { size, pixels };
}

/** The same picture as shapes, for the readme's pictures. */
function svg(size) {
  const lights = squares(size).map(([x, y, width, colour]) => `<path d="M${x} ${y}h${width}v${width}h-${width}z" fill="${colour}"/>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">
<!-- Drawn by tools/icons/draw.mjs. Change that, not this file. -->
<rect width="${size}" height="${size}" rx="${size * ROUND}" fill="${TILE}"/>
${lights.join("\n")}
</svg>
`;
}

const write = (name, data) => writeFileSync(new URL(name, out), data);
const small = Object.keys(SIZES).map(Number);

write("app-icon.svg", svg(1024));
write("icon.png", png(draw(512)));
write("128x128@2x.png", png(draw(256)));
write("128x128.png", png(draw(128)));
write("32x32.png", png(draw(32)));
write("icon.ico", ico([32, ...small.filter((size) => size !== 32), 256].map(draw)));
write("icon.icns", icns(draw));
// The ones Dogear picks from itself, for the clock and its windows (src-tauri/src/icon.rs).
mkdirSync(new URL("small/", out), { recursive: true });
for (const size of small.filter((size) => size <= 48)) write(`small/${size}.png`, png(draw(size)));
