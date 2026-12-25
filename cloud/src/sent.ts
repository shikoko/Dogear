// The pictures and videos an AI sent, for Dogear's code to look at. It only reads how each one begins, and the part of an
// MP4 that says what's in it. So only those pieces are fetched, and any number of large files can be in one answer.

/** Enough for any picture, and for most videos that were made to be watched while they're loading. */
const START = 64 * 1024;
/** The part of an MP4 that says what's in it. What Dogear looks for is near its start. */
const MOST_ABOUT = 4 * 1024 * 1024;
/** A video that's fine has only a few parts before that one. */
const MOST_PARTS = 30;

/** Bytes of a file from `offset`. Nothing if the file isn't there. */
export type Read = (offset: number, length: number) => Promise<Uint8Array | undefined>;

/** A whole file, of which only some pieces are known. The rest is zeros. The library reads it like any other. */
export class Pieces {
  private readonly pieces: { at: number; bytes: Uint8Array }[] = [];

  constructor(readonly byteLength: number) {}

  add(at: number, bytes: Uint8Array) {
    this.pieces.push({ at, bytes });
  }

  has(from: number, to: number): boolean {
    return this.pieces.some(({ at, bytes }) => at <= from && Math.min(to, this.byteLength) <= at + bytes.length);
  }

  slice(from: number, to: number): Uint8Array {
    const end = Math.min(to, this.byteLength);
    const part = new Uint8Array(Math.max(end - from, 0));
    for (const { at, bytes } of this.pieces) {
      const [first, last] = [Math.max(from, at), Math.min(end, at + bytes.length)];
      if (first < last) part.set(bytes.subarray(first - at, last - at), first - from);
    }
    return part;
  }
}

/** The pieces of a file that say what it is. Nothing if it isn't there. */
export async function look(size: number, read: Read): Promise<Pieces | undefined> {
  const file = new Pieces(size);
  /** False if the file isn't there. */
  const has = async (from: number, length: number, atLeast = length) => {
    if (file.has(from, from + atLeast)) return true;
    const bytes = await read(from, Math.min(length, size - from));
    if (bytes) file.add(from, bytes);
    return bytes !== undefined;
  };
  if (!(await has(0, START))) return undefined;
  const name = (at: number) => new TextDecoder("latin1").decode(file.slice(at + 4, at + 8));
  if (name(0) !== "ftyp") return file;
  // The same way through its parts as in src-tauri/notes/src/after.rs.
  for (let at = 0, parts = 0; at + 8 <= size && parts < MOST_PARTS; parts++) {
    if (!(await has(at, START, 16))) return undefined;
    const head = new Uint8Array(16);
    head.set(file.slice(at, at + 16));
    const numbers = new DataView(head.buffer);
    const said = numbers.getUint32(0);
    const length = said === 1 ? Number(numbers.getBigUint64(8)) : said || size - at;
    if (name(at) === "moov") return (await has(at, Math.min(length, MOST_ABOUT))) ? file : undefined;
    if (length < 8) break;
    at += length;
  }
  return file;
}
