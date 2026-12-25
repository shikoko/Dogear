import { type KeyboardEvent, useState } from "react";
import "./styles/naming.css";

interface Props {
  /** What it's the name of. */
  what: string;
  name: string;
  longest: number;
  /** What else to know about the name. */
  hint?: string;
  /** True if it worked. */
  onName: (name: string) => Promise<boolean>;
  onEnd: () => void;
}

/** A name to change, in the place where it stood. */
export function Naming({ what, name, longest, hint, onName, onEnd }: Props) {
  const [text, setText] = useState(name);
  const [saving, setSaving] = useState(false);

  async function onKey(event: KeyboardEvent) {
    if (event.key === "Escape") onEnd();
    if (event.key !== "Enter" || event.nativeEvent.isComposing || saving) return;
    setSaving(true);
    const worked = await onName(text);
    setSaving(false);
    if (worked) onEnd();
  }

  return (
    <div className="naming">
      <input
        autoFocus
        aria-label={what}
        value={text}
        maxLength={longest}
        onChange={(event) => setText(event.target.value)}
        onFocus={(event) => event.target.select()}
        onKeyDown={(event) => void onKey(event)}
        // Leaving it without Enter keeps the old name.
        onBlur={() => !saving && onEnd()}
      />
      <p>Enter keeps the name.{hint && ` ${hint}`}</p>
    </div>
  );
}
