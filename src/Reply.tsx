import type { KeyboardEvent } from "react";

interface Props {
  text: string;
  onText: (text: string) => void;
  /** Enter. It isn't called with nothing typed. */
  onSend: () => void;
}

/** Where you answer a question. Shift+Enter starts a new line. */
export function Reply({ text, onText, onSend }: Props) {
  function onKey(event: KeyboardEvent) {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    if (!event.repeat && text.trim()) onSend();
  }
  return (
    <textarea
      className="reply"
      autoFocus
      aria-label="Your answer"
      placeholder="Your answer"
      value={text}
      onChange={(event) => onText(event.target.value)}
      onKeyDown={onKey}
    />
  );
}
