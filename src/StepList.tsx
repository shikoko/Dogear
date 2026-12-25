import { useEffect, useRef } from "react";
import type { Listed } from "./api";
import { CopyDots, PartDots, StepDots } from "./dots";
import { checkedAt, inList, keyOf, kindOf, left, nameOf, SAID, stateOf, stepsOf, wordsOf } from "./lib/plans";
import { when } from "./lib/notes";
import { isNeeded, treeOf } from "./lib/ways";
import type { Plan, Step } from "./planApi";
import { Thumbnail } from "./Thumbnail";
import { Twigs } from "./Ways";
import "./styles/copy-new.css";
import "./styles/pixel-button.css";

interface Props {
  plan: Plan;
  others: Plan[];
  notes: Listed[];
  /** The key of the step that's open. */
  on: string;
  copied: boolean;
  onCopy: () => void;
  onStep: (key: string) => void;
  onTick: (step: Step, ticked: boolean) => void;
  onPlan: (plan: Plan) => void;
}

/** Every step of the plan, and the project's other plans under them. */
export function StepList({ plan, others, notes, on, copied, onCopy, onStep, onTick, onPlan }: Props) {
  const steps = stepsOf(plan);
  // What comes after a point to stop at waits until you go on.
  const stop = steps.findIndex((step) => step.kind === "stop" && stateOf(plan, step) === "open");
  const waits = new Set(stop < 0 ? [] : steps.slice(stop + 1).map((step) => step.key));
  const row = (step: Step) => (
    <Row
      key={step.key}
      plan={plan}
      step={step}
      checks={checkedAt(plan, step, notes)}
      open={step.key === on}
      waits={waits.has(step.key)}
      onOpen={() => onStep(step.key)}
      onTick={(ticked) => onTick(step, ticked)}
    />
  );
  const older = others.some((it) => it.at > plan.at) ? "Other plans" : "Earlier plans";
  return (
    <div className="list">
      {steps.length > 0 && (
        <div className="copy-new">
          <button type="button" className="pixel" onClick={onCopy}>
            <CopyDots />
            <span className="caps" role="status">
              {copied ? "Copied. Paste it to Claude" : left(plan) > 0 && !plan.ended ? "Copy results so far" : "Copy the results"}
            </span>
          </button>
        </div>
      )}
      {plan.sections.map(
        (section, index) =>
          section.steps.length > 0 && (
            <section key={index}>
              {section.name && <h2>{section.name}</h2>}
              <Twigs plan={plan} twigs={treeOf(section.steps)} row={row} />
            </section>
          ),
      )}
      {others.length > 0 && (
        <section>
          <h2>{older}</h2>
          {others.map((it) => (
            <button type="button" className="step earlier" key={keyOf(it)} title={it.title} onClick={() => onPlan(it)}>
              <span>{it.part ? inList(it) : nameOf(it)}</span> <small>{when(it.at)}</small>
            </button>
          ))}
        </section>
      )}
    </div>
  );
}

interface RowProps {
  plan: Plan;
  step: Step;
  checks: Listed | undefined;
  open: boolean;
  waits: boolean;
  onOpen: () => void;
  onTick: (ticked: boolean) => void;
}

function Row({ plan, step, checks, open, waits, onOpen, onTick }: RowProps) {
  const state = stateOf(plan, step);
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Newer browsers return a promise from this, which an effect must not return.
    if (open) void row.current?.scrollIntoView({ block: "nearest" });
  }, [open]);
  const kind = kindOf(plan, step);
  const words = wordsOf(step, checks);
  const says = (
    <>
      <StepDots kind={kind} /> <span>{words}</span>
      {step.parts.some((part) => part.what === "commit") && <PartDots kind="commit" small />}
      {checks && <Thumbnail listed={checks} />}
    </>
  );
  // Whether it's yours to do depends on what you answer, so there's nothing to open yet.
  if (!isNeeded(plan, step)) {
    return (
      <div className={`step is-${kind}`} title={step.title ? step.text : words}>
        {says}
      </div>
    );
  }
  return (
    <div className="row" ref={row}>
      <button
        type="button"
        className={`step is-${kind}${waits && !open ? " waits" : ""}`}
        aria-current={open}
        aria-label={SAID[kind] ? `${SAID[kind]}: ${words}` : words}
        title={step.title ? step.text : words}
        onClick={onOpen}
      >
        {says}
      </button>
      {/* Over the light, so that it can be ticked without opening the step. What's wrong is only taken back in the step, and
          a question is answered there. */}
      {step.kind === "step" && !step.asks && (state === "open" || state === "done") && (
        <button
          type="button"
          className="step-tick"
          aria-pressed={state === "done"}
          aria-label={`Tick: ${words}`}
          title={state === "done" ? "Take the tick away" : "Done"}
          onClick={() => onTick(state !== "done")}
        />
      )}
    </div>
  );
}
