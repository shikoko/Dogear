import { useState } from "react";
import type { Listed } from "./api";
import { CopyButton } from "./CopyButton";
import { BinIcon } from "./icons";
import { EndPlan } from "./EndPlan";
import { nameOf } from "./lib/plans";
import { Lights } from "./Lights";
import { when } from "./lib/notes";
import type { Plan } from "./planApi";

interface Props {
  plan: Plan;
  notes: Listed[];
  /** The key of the step that's open. */
  on: string;
  onStep: (key: string) => void;
  onEnd: () => void;
  onDelete: () => void;
}

/** Which plan it is, and under it a light for each step. */
export function PlanBar({ plan, notes, on, onStep, onEnd, onDelete }: Props) {
  const [asking, setAsking] = useState(false);
  return (
    <header className="plan-bar">
      <div className="branch">
        <b title={nameOf(plan)}>{nameOf(plan)}</b>
        {plan.branch && <CopyButton key={plan.branch} text={plan.branch} what="the branch's name" />}
        <small>{[plan.version, when(plan.at)].filter(Boolean).join(", ")}</small>
        {/* At the end, the button to end it is beside the results. */}
        {!asking && (on || plan.ended) && <EndPlan plan={plan} onEnd={onEnd} />}
        {asking ? (
          <>
            <button type="button" onClick={onDelete}>
              Move it to the Recycle Bin
            </button>
            <button type="button" className="quiet" onClick={() => setAsking(false)}>
              Keep it
            </button>
          </>
        ) : (
          <button
            type="button"
            className="quiet"
            title="Move this plan to the Recycle Bin"
            aria-label="Move this plan to the Recycle Bin"
            onClick={() => setAsking(true)}
          >
            <BinIcon />
          </button>
        )}
      </div>
      <Lights plan={plan} notes={notes} on={on} onStep={onStep} />
    </header>
  );
}
