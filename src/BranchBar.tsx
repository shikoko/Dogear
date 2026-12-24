import { CopyButton } from "./CopyButton";
import type { Branch } from "./lib/checking";
import { useNameOf } from "./useNameOf";

/** The branch you're checking, and what to do before its fixes show. */
export function BranchBar({ branch }: { branch: Branch }) {
  const nameOf = useNameOf();
  return (
    <header className="branch">
      <b className={branch.name ? undefined : "none"} title={branch.name}>{branch.name || "No branch given"}</b>
      {branch.name && <CopyButton key={branch.name} text={branch.name} what="the branch's name" />}
      <small>{nameOf(branch.project)}</small>
      {branch.steps.length > 0 && (
        <ol aria-label="Do this first">
          <li>First</li>
          {branch.steps.map((step) => (
            <li key={step} className={step.length < 12 ? "to-do short" : "to-do"} title={step}>
              <span>{step}</span>
            </li>
          ))}
        </ol>
      )}
    </header>
  );
}
