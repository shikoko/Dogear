import { useState } from "react";
import { CheckIcon, CopyIcon } from "./icons";
import { copyText } from "./lib/clipboard";

/** Copies something small that's written beside it. `what` completes "Copy …". */
export function CopyButton({ text, what }: { text: string; what: string }) {
  const [copied, setCopied] = useState(false);
  const label = copied ? "Copied" : `Copy ${what}`;
  return (
    <button
      type="button"
      className="quiet"
      title={label}
      aria-label={label}
      onClick={() => void copyText(text).then(() => setCopied(true), () => setCopied(false))}
    >
      {copied ? <CheckIcon /> : <CopyIcon />}
    </button>
  );
}
