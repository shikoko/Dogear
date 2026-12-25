// A video, as far as Dogear looks at one: its parts, and what the last one says about the rest.

function part(name: string, inside: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(inside.length + 8);
  head.write(name, 4, "latin1");
  return Buffer.concat([head, inside]);
}

/** `size` is how much film it has. */
export function mp4({ size, codec = "avc1" }: { size: number; codec?: string }): Buffer {
  const about = Buffer.concat([Buffer.from(`.....${codec}......avcC`), Buffer.from([1, 100, 0, 40])]);
  return Buffer.concat([part("ftyp", Buffer.from("isomavc1")), part("mdat", Buffer.alloc(size, 7)), part("moov", about)]);
}
