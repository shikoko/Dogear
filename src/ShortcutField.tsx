import { type KeyboardEvent, useState } from "react";
import { shortcutFrom } from "./lib/shortcut";

interface Props {
  shortcut: string;
  onChange: (shortcut: string) => void;
}

/** Shows the shortcut. Click it, then press the new one. */
export function ShortcutField({ shortcut, onChange }: Props) {
  const [listening, setListening] = useState(false);

  function onKey(event: KeyboardEvent) {
    if (!listening || event.key === "Tab") return;
    event.preventDefault();
    if (event.key === "Escape") {
      setListening(false);
      return;
    }
    const pressed = shortcutFrom(event.nativeEvent);
    if (!pressed) return;
    setListening(false);
    if (pressed !== shortcut) onChange(pressed);
  }

  return (
    <button
      type="button"
      aria-label={listening ? "Press the new shortcut" : `Shortcut: ${shortcut}. Click to change it.`}
      className={listening ? "shortcut listening" : "shortcut"}
      onClick={() => setListening(true)}
      onBlur={() => setListening(false)}
      onKeyDown={onKey}
    >
      {listening ? "Press the new shortcut…" : shortcut.split("+").map((key) => <kbd key={key}>{key}</kbd>)}
    </button>
  );
}
