import { useState } from "react";
import type * as api from "./api";
import { copyText } from "./lib/clipboard";
import { forClaude, keyOf } from "./lib/notes";

interface Props {
  listed: api.Listed;
  all: api.Listed[];
  change: (asked: Promise<void>) => Promise<boolean>;
  onUndo: () => void;
}

/** What you just did, and a way back. */
export function JustDone({ listed, all, change, onUndo }: Props) {
  const [copied, setCopied] = useState(0);
  // As the note is now. It was still there to check when you pressed the button.
  const sentBack = all.find((it) => keyOf(it) === keyOf(listed))?.note.status === "claude";
  // Each one you send back replaces the one before it on the clipboard.
  const together = all.filter((it) => it.note.status === "claude" && it.project === listed.project);
  return (
    <div className="done" role="status">
      <span title={listed.note.text}>
        {copied > 0 && `Copied ${copied} notes. Paste them to Claude.`}
        {!copied && (sentBack ? "Copied for Claude: " : "Fixed: ")}
        {!copied && <b>{listed.note.text}</b>}
      </span>
      {sentBack && together.length > 1 && !copied && (
        <button
          type="button"
          onClick={() => void change(copyText(forClaude(together))).then((it) => setCopied(it ? together.length : 0))}
        >
          Copy all {together.length}
        </button>
      )}
      <button type="button" title="Ctrl+Z" onClick={onUndo}>
        Undo
      </button>
    </div>
  );
}
