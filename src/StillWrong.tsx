import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { CopyIcon } from "./icons";

/** Asks what's still wrong. */
export function StillWrong({ onSend, onCancel }: { onSend: (text: string) => Promise<void>; onCancel: () => void }) {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const form = useRef<HTMLDivElement>(null);
  // Its buttons can be below the edge of the window.
  useEffect(() => {
    // Newer browsers return a promise from this, which an effect must not return.
    void form.current?.scrollIntoView({ block: "nearest" });
  }, []);

  async function send() {
    if (sending || !text.trim()) return;
    setSending(true);
    await onSend(text);
    setSending(false);
  }

  function onKey(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Escape") onCancel();
    if (event.key !== "Enter" || event.shiftKey) return;
    event.preventDefault();
    void send();
  }

  return (
    <div className="still-wrong" ref={form}>
      <textarea
        autoFocus
        aria-label="What's still wrong?"
        placeholder="What's still wrong?"
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={onKey}
      />
      <div className="actions">
        <button type="button" className="main" disabled={sending || !text.trim()} onClick={() => void send()}>
          <CopyIcon /> Copy for Claude again
        </button>
        <button type="button" className="quiet" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}
