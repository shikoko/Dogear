import { type RefObject, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import * as api from "./api";
import { heightFor } from "./lib/fit";
import { resizeHidden } from "./lib/resize";

/** How tall the line is that says how to get the keys back (NoKeys.tsx), with the gap under it. In pixels. */
const NO_KEYS = 26;

/** How tall the box has to be to show all of its step. Null without a step. There's always room for the line about the
 *  keys, so that the box doesn't change when you click in the app. */
function needsOf(box: HTMLElement): number | null {
  const what = box.querySelector<HTMLElement>(".what");
  const words = what?.firstElementChild;
  if (!what || !(words instanceof HTMLElement)) return null;
  // Without the scrollbar, which takes some of the width.
  what.style.overflow = "hidden";
  const line = box.querySelector(".no-keys") ? 0 : NO_KEYS;
  const needs = box.clientHeight - what.clientHeight + words.offsetHeight + line;
  what.style.overflow = "";
  return needs;
}

/**
 * Makes the small box as tall as the step in it, and gives a note the usual size back. Says if the box has to be hidden,
 * while its window changes. `showing` is what's in the box, and null while it isn't the small box.
 */
export function useFit(box: RefObject<HTMLElement | null>, showing: unknown): boolean {
  const [fitting, setFitting] = useState(false);
  const busy = useRef(false);
  const again = useRef(() => {});

  useLayoutEffect(() => {
    const note = box.current;
    if (!note || !showing) return;

    async function fit() {
      if (busy.current || !note) return;
      // Letters that show for the first time have another size until their font is there.
      if (document.fonts.status === "loading") {
        void document.fonts.ready.then(() => again.current());
        return;
      }
      const needs = needsOf(note);
      const height = heightFor(needs, window.innerHeight, window.screen.availHeight);
      if (height === window.innerHeight) return;
      busy.current = true;
      // Before the browser draws the step in a window that isn't right for it.
      flushSync(() => setFitting(true));
      try {
        await resizeHidden(
          () => api.fitNote(height),
          () => {},
        );
      } catch {
        // It stays as it was, and what doesn't fit can be scrolled to.
      }
      busy.current = false;
      setFitting(false);
      // There can be another step in it by now.
      if (box.current && needsOf(box.current) !== needs) again.current();
    }

    again.current = () => void fit();
    // It also tells once at the start, before the first time that this is drawn.
    const watching = new ResizeObserver(() => void fit());
    watching.observe(note);
    for (const part of note.querySelectorAll(".what, .what > :first-child")) watching.observe(part);
    return () => {
      again.current = () => {};
      watching.disconnect();
    };
  }, [box, showing]);

  return fitting;
}
