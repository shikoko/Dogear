// @vitest-environment node
import { expect, it } from "vitest";
import { look } from "../src/sent";
import { mp4 } from "./mp4";

/** Looks at a file, and says which pieces that took. */
async function lookAt(file: Buffer) {
  const reads: [number, number][] = [];
  const pieces = await look(file.length, async (offset, length) => {
    reads.push([offset, length]);
    return new Uint8Array(file.subarray(offset, offset + length));
  });
  return { reads, pieces: pieces! };
}

const text = (bytes: Uint8Array) => Buffer.from(bytes).toString("latin1");

it("only reads how a picture begins", async () => {
  const picture = Buffer.concat([Buffer.from("\x89PNG", "latin1"), Buffer.alloc(300_000, 1)]);
  const { reads, pieces } = await lookAt(picture);
  expect(reads).toEqual([[0, 65536]]);
  expect(pieces.byteLength).toBe(picture.length);
  expect(text(pieces.slice(0, 5))).toBe("\x89PNG\x01");
  expect([...pieces.slice(65534, 65538)]).toEqual([1, 1, 0, 0]);
  expect([pieces.slice(picture.length - 2, picture.length + 9).length, pieces.slice(picture.length + 1, picture.length + 9).length]).toEqual([2, 0]);
});

it("finds what a video says about itself at its end", async () => {
  const video = mp4({ size: 9_000_000 });
  const { reads, pieces } = await lookAt(video);
  const about = video.lastIndexOf("moov") - 4;
  expect(reads).toEqual([[0, 65536], [about, video.length - about]]);
  expect(text(pieces.slice(about, video.length))).toBe(text(video.subarray(about)));
});

it("stops where a video is broken, and has nothing if it isn't there", async () => {
  const whole = mp4({ size: 200_000 });
  expect((await lookAt(whole.subarray(0, whole.length - 30))).reads.length).toBeLessThan(3);
  const zeros = Buffer.concat([whole.subarray(0, 16), Buffer.from([0, 0, 0, 2]), Buffer.alloc(99)]);
  expect((await lookAt(zeros)).reads).toHaveLength(1);
  expect(await look(10, () => Promise.resolve(undefined))).toBeUndefined();
});
