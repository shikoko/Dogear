import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { CopyDots } from "./dots";
import "./styles/pixel-button.css";

interface Props {
  /** What you said before, to change it. */
  said?: string;
  asks?: string;
  /** For a step of a test plan, whose results are copied together later. */
  saves?: boolean;
  onSend: (text: string) => Promise<void>;
  onCancel: () => void;
}

/** Asks what's still wrong. */
export function StillWrong({ said = "", asks = "What's still wrong?", saves = false, onSend, onCancel }: Props) {
  const [text, setText] = useState(said);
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

  // Enter, as in the note box. Ctrl+Enter does the same, and Shift+Enter starts a new line.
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
        aria-label={asks}
        placeholder={asks}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={onKey}
      />
      <div className="actions">
        <button type="button" className="pixel accent" disabled={sending || !text.trim()} onClick={() => void send()}>
          {!saves && <CopyDots />} <span className="caps">{saves ? "Save" : "Copy for Claude again"}</span> <kbd aria-hidden="true">Enter</kbd>
        </button>
        <button type="button" className="quiet" onClick={onCancel}>
          Cancel <kbd aria-hidden="true">Esc</kbd>
        </button>
      </div>
    </div>
  );
}
