import { useState } from "react";
import { CopyButton } from "./CopyButton";
import { BinIcon } from "./icons";
import { left, nameOf, stateOf, stepsOf } from "./lib/plans";
import { when } from "./lib/notes";
import type { Plan } from "./planApi";

/** Which plan it is, and a light for each step. */
export function PlanBar({ plan, on, onDelete }: { plan: Plan; on: string; onDelete: () => void }) {
  const [asking, setAsking] = useState(false);
  const steps = stepsOf(plan);
  return (
    <header className="branch">
      <b title={plan.title || plan.file}>{nameOf(plan)}</b>
      {plan.branch && <CopyButton key={plan.branch} text={plan.branch} what="the branch's name" />}
      <small>
        {[plan.version, plan.project, when(plan.at)].filter(Boolean).join(", ")}
      </small>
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
      <span className="far">
        {steps.length - left(plan)} of {steps.length}
      </span>
      <span className={steps.length > 24 ? "lights many" : "lights"} aria-hidden="true">
        {plan.sections
          .filter((section) => section.steps.length > 0)
          .map((section, index) => (
            <i key={index}>
              {section.steps.map((step) => (
                <u key={step.key} className={`is-${step.key === on ? "now" : stateOf(plan, step)}`} />
              ))}
            </i>
          ))}
      </span>
    </header>
  );
}
