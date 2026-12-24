import { type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from "react";
import "./styles/pixel-button.css";
import "./styles/words-box.css";

interface Props {
  /** What you said before, to change it. */
  said?: string;
  asks: string;
  /** As large as the words it's in place of. */
  size?: "title" | "long";
  /** What's on the button. */
  children: ReactNode;
  /** With nothing typed, the button is this, and sends that. Without it, there's nothing to send. */
  empty?: string;
  onSend: (text: string) => Promise<void>;
  onCancel: () => void;
}

/** Where you type something about a note that's there already. */
export function WordsBox({ said = "", asks, size, children, empty, onSend, onCancel }: Props) {
  const [text, setText] = useState(said);
  const [sending, setSending] = useState(false);
  const form = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const nothing = !text.trim();
  useEffect(() => {
    // After what's there, as you'd go on writing.
    box.current?.setSelectionRange(box.current.value.length, box.current.value.length);
    // Its buttons can be below the edge of the window.
    // Newer browsers return a promise from this, which an effect must not return.
    void form.current?.scrollIntoView({ block: "nearest" });
  }, []);

  async function send() {
    if (sending || (nothing && !empty)) return;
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
    <div className={["words-box", size].filter(Boolean).join(" ")} ref={form}>
      <textarea
        ref={box}
        autoFocus
        aria-label={asks}
        placeholder={asks}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={onKey}
      />
      <div className="actions">
        <button type="button" className="pixel accent" disabled={sending || (nothing && !empty)} onClick={() => void send()}>
          {nothing && empty ? <span className="caps">{empty}</span> : children} <kbd aria-hidden="true">Enter</kbd>
        </button>
        <button type="button" className="quiet" onClick={onCancel}>
          Cancel <kbd aria-hidden="true">Esc</kbd>
        </button>
      </div>
    </div>
  );
}
