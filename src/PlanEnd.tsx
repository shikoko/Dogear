import { useEffect, useEffectEvent, useState } from "react";
import type { Listed } from "./api";
import { CopyResults, Steer } from "./AnswerBar";
import { BigPicture } from "./BigPicture";
import { PlanDots, StepDots } from "./dots";
import { EndPlan } from "./EndPlan";
import { alongWith, inList, isGoing, isTold, left, tally } from "./lib/plans";
import { Lights } from "./Lights";
import type { Plan } from "./planApi";
import { NotesAlong } from "./SoFar";
import { Tile } from "./Tile";
import { useKeys } from "./useKeys";
import { Wall } from "./Wall";
import "./styles/pixel-button.css";
import "./styles/panels.css";
import "./styles/home.css";
import "./styles/plan-ends.css";

/** How long it stays once there's nothing left to do here, in milliseconds. The button fills for as long (plan-ends.css). */
export const STAYS = 5000;

interface Props {
  plan: Plan;
  /** The project's. */
  notes: Listed[];
  /** The plan to go on with. Home if there's none. */
  next: Plan | undefined;
  /** You just answered the last step, so the tick draws itself. */
  fresh: boolean;
  /** The results were copied, and nothing changed since. */
  copied: boolean;
  onCopy: () => void;
  onNext: () => void;
  onEnd: () => void;
  onBack: (() => void) | undefined;
  onNote: (note: Listed) => void;
}

/** The end of a plan: a tick, how it went, and the results to copy. Then it goes on to the next plan by itself. */
export function PlanEnd({ plan, notes, next, fresh, copied, onCopy, onNext, onEnd, onBack, onNote }: Props) {
  const told = isTold(plan);
  const [going, setGoing] = useGoingOn(told, onNext);
  // Until Claude has the results, copying them is what's left to do.
  useKeys({ enter: told ? onNext : onCopy });

  const { done, wrong, skipped, open } = tally(plan);
  const whole = left(plan) === 0;
  const says = () => {
    if (copied) return "The results are copied. Paste them to Claude.";
    if (!told) return "Copy the results, and paste them to Claude.";
    return done + wrong + skipped > 0 ? "Claude has the results." : "You didn't test anything in it.";
  };
  return (
    <main className="home plan-end">
      <BigPicture
        behind={<Wall shows={whole ? "tick" : "dash"} draws={whole && fresh} dog={whole} />}
        title={whole ? "That's the whole plan" : "You ended this plan"}
        words={says()}
      >
        <div className="actions">
          <CopyResults says="Copy the results" main={!told} copied={copied} onCopy={onCopy} />
          {!isGoing(plan) && (
            <button
              type="button"
              className={`pixel${told ? " accent" : ""}${going ? " going" : ""}`}
              title={next?.title}
              aria-keyshortcuts={told ? "Enter" : undefined}
              onClick={onNext}
            >
              <span className="caps">{next?.part ? `Go to part ${next.part.number}` : next ? "Go to the next plan" : "Go Home"}</span>
              {told && <kbd aria-hidden="true">Enter</kbd>}
            </button>
          )}
          {going && (
            <button type="button" className="quiet" onClick={() => setGoing(false)}>
              Stay here
            </button>
          )}
          {!plan.ended && <EndPlan plan={plan} onEnd={onEnd} />}
          <span className="tail">
            <Steer onBack={onBack} onNext={undefined} />
          </span>
        </div>
      </BigPicture>
      <div className="tiles">
        <Tile className="plan-tile" picture={<PlanDots />} name="Next">
          {next ? (
            <>
              <h3 title={next.title}>{inList(next)}</h3>
              <Lights plan={next} notes={notes} on="" onStep={onNext} />
            </>
          ) : (
            <p>Everything is tested.</p>
          )}
        </Tile>
        <Tile picture={<StepDots kind="done" />} name="Done" colour="is-done" count={done} />
        <Tile picture={<StepDots kind="wrong" />} name="Wrong" colour="is-wrong" count={wrong} />
        {skipped > 0 && <Tile picture={<StepDots kind="skipped" />} name="Skipped" colour="is-skipped" count={skipped} />}
        {open > 0 && <Tile picture={<StepDots kind="open" />} name="Not tested" count={open} />}
      </div>
      {alongWith(plan, notes).length > 0 && (
        <section className="panel">
          <h2>These notes go along</h2>
          <NotesAlong plan={plan} notes={notes} onNote={onNote} />
        </section>
      )}
    </main>
  );
}

/** Goes on after a while, once you copied the results here. A plan that you open again stays. */
function useGoingOn(told: boolean, onNext: () => void) {
  const [was, setWas] = useState(told);
  const [going, setGoing] = useState(false);
  if (told !== was) {
    setWas(told);
    setGoing(told);
  }
  const goOn = useEffectEvent(onNext);
  useEffect(() => {
    if (!going) return;
    const timer = setTimeout(() => goOn(), STAYS);
    return () => clearTimeout(timer);
  }, [going]);
  return [going, setGoing] as const;
}
