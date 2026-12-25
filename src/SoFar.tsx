import type { Listed } from "./api";
import { StepDots } from "./dots";
import { alongWith, tally } from "./lib/plans";
import type { Plan } from "./planApi";
import { NoteCards } from "./NoteCards";

interface Props {
  plan: Plan;
  /** The project's. */
  notes: Listed[];
  onNote: (note: Listed) => void;
}

/** How it went until a point to stop at, before you copy it. */
export function SoFar({ plan, notes, onNote }: Props) {
  const { done, wrong, skipped } = tally(plan);
  return (
    <section>
      <h2>So far</h2>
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
      </ul>
      <NotesAlong plan={plan} notes={notes} onNote={onNote} />
    </section>
  );
}

/** The notes that go along with the results, each with its step. */
export const NotesAlong = ({ plan, notes, onNote }: Props) => {
  const along = alongWith(plan, notes);
  const stepOf = (note: Listed) => along.find((it) => it.note === note)?.step;
  return <NoteCards notes={along.map(({ note }) => note)} about={(note) => stepOf(note) ?? ""} onNote={onNote} />;
};
