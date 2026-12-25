/** How tall the small box is for a note. It's never lower than this (BOX in windows.rs). */
export const LEAST = 212;
/** A step can make it this much of the screen, so that you still see what you're testing. */
const MOST = 0.5;
/** Room left over at the end of a step that's fine to keep. The box is gone for a moment whenever its size changes. */
const SPARE = 40;

/** How tall the small box should be for a step that needs this much, or for a note. */
export function heightFor(needs: number | null, now: number, screen: number): number {
  const wanted = Math.ceil(Math.max(LEAST, Math.min(needs ?? LEAST, screen * MOST)));
  // On a screen that's scaled, the window can be a pixel off.
  const fine = now >= wanted - 1 && now <= wanted + (needs === null ? 1 : SPARE);
  return fine ? now : wanted;
}
