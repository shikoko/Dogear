import type { Listed, Running } from "./api";
import { BeforeAfter } from "./BeforeAfter";
import { StatusDots, StepDots } from "./dots";
import { UpdateFirst, WhereFixed } from "./FixVersion";
import { answerable, besides, saidIn, stateOf } from "./lib/plans";
import { runningFor } from "./lib/version";
import { NoteCards } from "./NoteCards";
import type { Plan, Step } from "./planApi";
import { Thumbnail } from "./Thumbnail";
import { Tries } from "./Tries";

interface Props {
  plan: Plan;
  step: Step;
  notes: Listed[];
  checks: Listed;
  running: Running[];
  keys: boolean;
  onNote: (note: Listed) => void;
  onStep: (key: string) => void;
}

/** The note a step checks, with Before and After if there's a fix, and the other notes it checks under it. */
export function NoteAtStep({ plan, step, notes, checks, running, keys, onNote, onStep }: Props) {
  const { note } = checks;
  const fixed = answerable(checks);
  const older = runningFor(plan.project, plan.version, running).older;
  return (
    <li className="note-at-step">
      <StatusDots status={note.status} />
      <Heading step={step} words={fixed && note.status === "check" ? "Is your note fixed?" : "Your note"} />
      {fixed ? (
        <>
          <p className="said">{note.text}</p>
          {!older && <UpdateFirst listed={checks} apps={running} />}
          <BeforeAfter key={checks.id} listed={checks} keys={keys} />
          <p className="fix">{note.fix}</p>
          <WhereFixed listed={checks} apps={running} />
          <Tries listed={checks} />
        </>
      ) : (
        <NoteCards notes={[checks]} onNote={onNote} />
      )}
      <Others plan={plan} step={step} notes={notes} onStep={onStep} />
    </li>
  );
}

/** The same for a note that's deleted. Dogear does that some time after it's fixed. */
export function NoteGone({ plan, step, notes, onStep }: Pick<Props, "plan" | "step" | "notes" | "onStep">) {
  const state = stateOf(plan, step);
  return (
    <li className={`note-at-step is-${state}`}>
      <StepDots kind={state} />
      <Heading step={step} words="Your note" />
      <p className="said">{saidIn(step.note)}</p>
      <p className="fix">This note is deleted.</p>
      <Others plan={plan} step={step} notes={notes} onStep={onStep} />
    </li>
  );
}

const Heading = ({ step, words }: { step: Step; words: string }) => (
  <h2>
    <span className="caps">{words}</span>
    {step.of > 1 && (
      <em className="caps">
        {step.turn} of {step.of}
      </em>
    )}
  </h2>
);

/** The other notes the step checks. */
const Others = ({ plan, step, notes, onStep }: Pick<Props, "plan" | "step" | "notes" | "onStep">) =>
  besides(plan, step).map((other) => {
    const its = notes.find((it) => it.project === plan.project && it.id === other.note);
    const state = stateOf(plan, other);
    return (
      <button type="button" className="other-note" key={other.key} onClick={() => onStep(other.key)}>
        {its && <Thumbnail listed={its} />}
        <span className="words">
          <strong>{its?.note.text ?? saidIn(other.note)}</strong>
          <small>
            {other.turn} of {other.of}
          </small>
        </span>
        {state !== "open" && (
          <span className={`is-${state}`} role="img" aria-label={state === "done" ? "Fixed" : "Still wrong"}>
            <StepDots kind={state} />
          </span>
        )}
      </button>
    );
  });
