// Writes pictures as PNG, ICO (Windows) and ICNS (macOS). A picture is { size, pixels }, four bytes a pixel: red, green,
// blue and how solid it is.
import { crc32, deflateSync } from "node:zlib";

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function chunk(type, data) {
  const named = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(named.length + 8);
  out.writeUInt32BE(data.length, 0);
  named.copy(out, 4);
  out.writeUInt32BE(crc32(named), named.length + 4);
  return out;
}

export function png({ size, pixels }) {
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0);
  head.writeUInt32BE(size, 4);
  head.set([8, 6], 8); // 8 bits for each of red, green, blue and how solid it is
  const line = size * 4;
  const lines = Buffer.alloc((line + 1) * size);
  for (let y = 0; y < size; y++) pixels.copy(lines, y * (line + 1) + 1, y * line, (y + 1) * line);
  return Buffer.concat([PNG, chunk("IHDR", head), chunk("IDAT", deflateSync(lines, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

/** A picture as an ICO has it: from the bottom up, blue first, then a mask that's only read by very old programs. */
function bitmap({ size, pixels }) {
  const mask = Math.ceil(size / 32) * 4;
  const out = Buffer.alloc(40 + size * size * 4 + mask * size);
  out.writeUInt32LE(40, 0);
  out.writeInt32LE(size, 4);
  out.writeInt32LE(size * 2, 8); // the picture and the mask
  out.writeUInt16LE(1, 12);
  out.writeUInt16LE(32, 14);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const from = ((size - 1 - y) * size + x) * 4;
      const [red, green, blue, solid] = pixels.subarray(from, from + 4);
      out.set([blue, green, red, solid], 40 + (y * size + x) * 4);
      if (solid < 128) out[40 + size * size * 4 + y * mask + (x >> 3)] |= 0x80 >> (x & 7);
    }
  }
  return out;
}

/** Tauri reads the first picture only, and wants it to be the one of 32 pixels. */
export function ico(pictures) {
  const datas = pictures.map((it) => (it.size >= 256 ? png(it) : bitmap(it)));
  const head = Buffer.alloc(6 + 16 * pictures.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(pictures.length, 4);
  let offset = head.length;
  pictures.forEach(({ size }, n) => {
    const at = 6 + 16 * n;
    head.set([size & 255, size & 255, 0, 0], at); // 256 is written as 0
    head.writeUInt16LE(1, at + 4);
    head.writeUInt16LE(32, at + 6);
    head.writeUInt32LE(datas[n].length, at + 8);
    head.writeUInt32LE(offset, at + 12);
    offset += datas[n].length;
  });
  return Buffer.concat([head, ...datas]);
}

const ICNS = { ic11: 32, ic12: 64, ic07: 128, ic13: 256, ic08: 256, ic14: 512, ic09: 512, ic10: 1024 };

/** `draw` gives the picture for a size. */
export function icns(draw) {
  const parts = Object.entries(ICNS).map(([type, size]) => {
    const data = png(draw(size));
    const head = Buffer.alloc(8);
    head.write(type, 0, "latin1");
    head.writeUInt32BE(data.length + 8, 4);
    return Buffer.concat([head, data]);
  });
  const head = Buffer.alloc(8);
  head.write("icns", 0, "latin1");
  head.writeUInt32BE(8 + parts.reduce((sum, it) => sum + it.length, 0), 4);
  return Buffer.concat([head, ...parts]);
}
