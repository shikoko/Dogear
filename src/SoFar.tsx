import type { Listed } from "./api";
import { StepDots } from "./dots";
import { canEnd, isAt, stateOf, stepsOf, tally } from "./lib/plans";
import type { Plan } from "./planApi";
import { NoteCards } from "./NoteCards";

interface Props {
  plan: Plan;
  /** The project's. */
  notes: Listed[];
  /** Every step has an answer, or you ended the plan. */
  end: boolean;
  copied: boolean;
  onNote: (note: Listed) => void;
}

/** How it went, before you copy it. */
export function SoFar({ plan, notes, end, copied, onNote }: Props) {
  const { done, wrong, skipped, open } = tally(plan);
  const steps = stepsOf(plan);
  // The ones that go along with the results: new ones, and what's wrong now.
  const wrongAt = (it: Listed) => steps.findIndex((step) => step.note === it.id && stateOf(plan, step) === "wrong");
  const madeHere = (it: Listed) => it.note.plan === plan.name;
  const shown = notes.filter((it) => (it.note.status === "new" && madeHere(it)) || wrongAt(it) >= 0);
  const about = (it: Listed) => {
    const at = madeHere(it) ? steps.findIndex((step) => isAt(step, it)) : wrongAt(it);
    return at < 0 ? "" : `Step ${at + 1}`;
  };
  return (
    <>
      {end && (
        <p className="lead">
          {copied
            ? "The results are copied. Paste them to Claude."
            : canEnd(plan)
              ? "Copy the results, and paste them to Claude."
              : "This plan is finished, and Claude has the results."}
        </p>
      )}
      <section>
        <h2>{end ? "How it went" : "So far"}</h2>
        <ul className="so-far">
          <li className="is-done">
            <StepDots kind="done" /> <span>{done} done</span>
          </li>
          {wrong > 0 && (
            <li className="is-wrong">
              <StepDots kind="wrong" /> <span>{wrong} wrong</span>
            </li>
          )}
          {skipped > 0 && (
            <li className="is-skipped">
              <StepDots kind="skipped" /> <span>{skipped} skipped</span>
            </li>
          )}
          {end && open > 0 && (
            <li>
              <StepDots kind="open" /> <span>{open} not tested</span>
            </li>
          )}
        </ul>
        <NoteCards notes={shown} about={about} onNote={onNote} />
      </section>
    </>
  );
}
