import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import * as api from "./api";
import { shortcutFrom } from "./lib/shortcut";

interface Props {
  /** "Shortcut", or which one it is. */
  name: string;
  /** Empty if there isn't one yet: then it waits for you to press one. */
  shortcut: string;
  /** Having none is fine, so it only waits once you click it. */
  optional?: boolean;
  onChange: (shortcut: string) => void;
}

/** Shows a shortcut. Click it, then press the new one. */
export function ShortcutField({ name, shortcut, optional = false, onChange }: Props) {
  const [listening, setListening] = useState(!shortcut && !optional);

  function choose(pressed: string) {
    setListening(false);
    if (pressed !== shortcut) onChange(pressed);
  }

  const latest = useRef(choose);
  useEffect(() => {
    latest.current = choose;
  });
  useEffect(() => {
    if (!listening) return;
    const heard = api.onShortcut((pressed) => latest.current(pressed));
    return () => void heard.then((stop) => stop());
  }, [listening]);

  function onKey(event: KeyboardEvent) {
    if (!listening || event.key === "Tab") return;
    event.preventDefault();
    if (event.key === "Escape") {
      setListening(false);
      return;
    }
    const pressed = shortcutFrom(event.nativeEvent);
    if (pressed) choose(pressed);
  }

  const words = listening ? "Press the new shortcut" : "Click to choose a shortcut";
  return (
    <button
      type="button"
      autoFocus={!shortcut && !optional}
      aria-label={listening || !shortcut ? `${name}: ${words}` : `${name}: ${shortcut}. Click to change it.`}
      className={listening ? "shortcut listening" : "shortcut"}
      onClick={() => setListening(true)}
      onBlur={() => setListening(false)}
      onKeyDown={onKey}
    >
      {listening ? `${words}…` : shortcut ? shortcut.split("+").map((key) => <kbd key={key}>{key}</kbd>) : words}
    </button>
  );
}
