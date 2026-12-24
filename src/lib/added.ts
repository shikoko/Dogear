import type { Added, Listed } from "../api";

/** What you added once this many fixes hadn't done it, and which of the additions each one is. If a fix was taken back
    since, what came after it goes with the last one that's left. */
export function addedAfter({ added = [], stillWrong = [] }: Listed["note"], tries: number): [number, Added][] {
  return added
    .map((it, at): [number, Added] => [at, it])
    .filter(([, it]) => Math.min(it.tries ?? 0, stillWrong.length) === tries);
}
