import { useState } from "react";
import type * as api from "./api";
import { copyText } from "./lib/clipboard";
import { answered, sentBack } from "./lib/checking";
import { forClaude } from "./lib/notes";

interface Props {
  listed: api.Listed;
  /** It's the note that's open, so its words are there already. */
  here: boolean;
  all: api.Listed[];
  change: (asked: Promise<void>) => Promise<boolean>;
  onUndo: () => void;
  /** Shows all the answers together, once every note has one. */
  onAll?: () => void;
}

/** What you answered, and a way back. */
export function JustDone({ listed, here, all, change, onUndo, onAll }: Props) {
  const [copied, setCopied] = useState(0);
  const wrong = sentBack(listed);
  // Each one you send back replaces the one before it on the clipboard.
  const together = all.filter((it) => sentBack(it) && it.project === listed.project);
  return (
    <div className="done">
      <span role="status" title={listed.note.text}>
        {copied > 0 && `Copied ${copied} notes. Paste them to Claude.`}
        {!copied && here && (wrong ? "You sent it back to Claude." : "You said it's fixed.")}
        {!copied && !here && (
          <>
            {wrong ? "Copied for Claude: " : "Fixed: "}
            <b>{listed.note.text}</b>
          </>
        )}
      </span>
      {wrong && !here && together.length > 1 && !copied && (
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
      {onAll && (
        <button type="button" onClick={onAll}>
          See all {all.filter(answered).length}
        </button>
      )}
    </div>
  );
}
