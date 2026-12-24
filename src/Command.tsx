import { useState } from "react";
import { CopyDots, StepDots } from "./dots";
import { copyText } from "./lib/clipboard";

/** A command, which a click copies. */
export function Command({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className={copied ? "command is-done" : "command"}
      title={copied ? "Copied" : `Copy ${text}`}
      aria-label={copied ? `Copied ${text}` : `Copy ${text}`}
      onClick={() => void copyText(text).then(() => setCopied(true), () => setCopied(false))}
      // It may be the one you need again.
      onPointerLeave={() => setCopied(false)}
    >
      {copied ? <StepDots kind="done" /> : <CopyDots small />}
      <code>{text}</code>
    </button>
  );
}
