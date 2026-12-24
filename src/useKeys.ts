import { useEffect, useRef } from "react";

/** What to do for each key, by `event.key` in small letters. Ctrl+Z is "ctrl+z". */
export type Keys = Record<string, () => void>;

/** Does things for keys anywhere in the window, but never while you're typing. Null for no keys. */
export function useKeys(keys: Keys | null) {
  const now = useRef(keys);
  useEffect(() => {
    now.current = keys;
  });

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.target instanceof Element && event.target.closest("input, textarea, select")) return;
      // A button that's held down would answer for one note after another.
      if (event.key === "Enter" && event.repeat) event.preventDefault();
      if (event.altKey || event.metaKey || event.shiftKey) return;
      const name = event.key.toLowerCase();
      const action = now.current?.[event.ctrlKey ? `ctrl+${name}` : name];
      if (!action) return;
      // Space would also press the button you clicked last, and a letter would be typed in what opens.
      event.preventDefault();
      // An arrow would also seek in a video you clicked.
      event.stopPropagation();
      // Or the browser would now draw a line around that button.
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      if (!event.repeat || name.startsWith("arrow")) action();
    }
    // Before the page's own parts get the key.
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);
}
