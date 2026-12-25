import type { CloudCopy } from "../cloudApi";

const MB = 1_000_000;
const GB = 1000 * MB;
/** Where Dogear stops, until its server has said so (cloud/src/room.ts). */
const MOST = 9 * GB;

const short = (number: number) => String(Math.round(number * 10) / 10);

/** "4 open notes, 86 MB" */
export function amount(notes: number, size: number): string {
  if (notes === 0) return "No open notes";
  const much = size >= GB ? `${short(size / GB)} GB` : `${Math.max(1, Math.round(size / MB))} MB`;
  return `${notes} open ${notes === 1 ? "note" : "notes"}, ${much}`;
}

const most = (now: CloudCopy) => now.most || MOST;

/** From 0 to 1. */
export const howFull = (now: CloudCopy) => (now.waiting > 0 ? 1 : Math.min(1, now.used / most(now)));

/** "0.1 of 9 GB", rounded up: a little isn't nothing. */
export function inGB(now: CloudCopy): string {
  return `${Math.ceil((now.used / GB) * 10) / 10} of ${short(most(now) / GB)} GB`;
}
