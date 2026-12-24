import { useState } from "react";
import { CheckIcon, CopyIcon } from "./icons";
import type { Branch } from "./lib/checking";
import { copyText } from "./lib/clipboard";

/** The branch you're checking, and what to do before its fixes show. */
export function BranchBar({ branch }: { branch: Branch }) {
  const [copied, setCopied] = useState(false);
  return (
    <header className="branch">
      <b className={branch.name ? undefined : "none"} title={branch.name}>{branch.name || "No branch given"}</b>
      {branch.name && (
        <button
          type="button"
          className="quiet"
          title={copied ? "Copied" : "Copy the branch's name"}
          aria-label={copied ? "Copied" : "Copy the branch's name"}
          onClick={() => void copyText(branch.name).then(() => setCopied(true), () => setCopied(false))}
        >
          {copied ? <CheckIcon /> : <CopyIcon />}
        </button>
      )}
      <small>{branch.project}</small>
      {branch.steps.length > 0 && (
        <ol aria-label="Do this first">
          <li>First</li>
          {branch.steps.map((step) => (
            <li key={step} className={step.length < 12 ? "step short" : "step"} title={step}>
              <span>{step}</span>
            </li>
          ))}
        </ol>
      )}
    </header>
  );
}
