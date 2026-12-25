import { type CSSProperties, type PointerEvent, useRef, useState } from "react";
import type { Listed } from "./api";
import { checkedAt, kindOf, left, placeOf, SAID, stateOf, stepsOf, wordsOf } from "./lib/plans";
import { neededIn } from "./lib/ways";
import type { Plan, Step } from "./planApi";
import "./styles/lights.css";

/** The card is this wide, and stays this far from the window's edges. */
const WIDTH = 288;
const EDGE = 12;

interface Props {
  plan: Plan;
  notes: Listed[];
  /** The key of the step that's open. */
  on: string;
  onStep: (key: string) => void;
}

/**
 * A light for each step. The one under the pointer glows and says which step it is, as the marks beside Tributary's
 * list do, and a click opens it. It's all for the mouse: the list has the same steps for the keyboard.
 */
export function Lights({ plan, notes, on, onStep }: Props) {
  const strip = useRef<HTMLDivElement>(null);
  const [lit, setLit] = useState<{ key: string; place: CSSProperties } | null>(null);
  const steps = stepsOf(plan);
  const step = steps.find((it) => it.key === lit?.key);
  const colour = (it: Step) => `is-${it.key === on ? "now" : stateOf(plan, it)}`;

  function light(event: PointerEvent<HTMLElement>, key: string) {
    const box = event.currentTarget.getBoundingClientRect();
    const middle = box.left + box.width / 2 - WIDTH / 2;
    const most = window.innerWidth - WIDTH - EDGE;
    // Under all of them, as a long plan's take two lines.
    const top = (strip.current?.getBoundingClientRect() ?? box).bottom + 6;
    setLit({ key, place: { width: WIDTH, top, left: Math.max(EDGE, Math.min(middle, most)) } });
  }

  if (steps.length === 0) return null;
  return (
    <div className="progress">
      <div
        ref={strip}
        className={steps.length > 24 ? "lights many" : "lights"}
        aria-hidden="true"
        onPointerLeave={() => setLit(null)}
      >
        {plan.sections
          .map((section) => neededIn(plan, section))
          .filter((some) => some.length > 0)
          .map((some, index) => (
            <i key={index}>
              {some.map((it) => (
                <u
                  key={it.key}
                  className={it === step ? `${colour(it)} lit` : colour(it)}
                  onPointerEnter={(event) => light(event, it.key)}
                  onClick={() => onStep(it.key)}
                />
              ))}
            </i>
          ))}
        {step && (
          <div className={`light-card ${colour(step)}`} key={step.key} style={lit?.place}>
            <small>
              {placeOf(plan, step)}
              <b>{step.key === on ? "You're here" : SAID[kindOf(plan, step)]}</b>
            </small>
            <p>{wordsOf(step, checkedAt(plan, step, notes))}</p>
          </div>
        )}
      </div>
      <span className="far">
        {steps.length - left(plan)} of {steps.length}
      </span>
    </div>
  );
}
