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
    /** You're going from button to button with Tab, so Enter and Space are for the button you're on. */
    let tabbing = false;
    const onPointer = () => (tabbing = false);
    function onKey(event: KeyboardEvent) {
      if (event.target instanceof Element && event.target.closest("input, textarea, select")) return;
      if (event.key === "Tab") tabbing = true;
      const onButton = event.target instanceof Element && event.target.closest("button, a") !== null;
      if (tabbing && onButton && (event.key === "Enter" || event.key === " ")) return;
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
    window.addEventListener("pointerdown", onPointer, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("pointerdown", onPointer, true);
    };
  }, []);
}
