import type { ReactNode } from "react";
import type { Listed, Running } from "./api";
import { PartDots } from "./dots";
import { capital } from "./lib/plans";
import { MenuPath } from "./MenuPath";
import { NoteAtStep } from "./NoteAtStep";
import type { Plan, Step } from "./planApi";
import { Words } from "./Words";
import "./styles/step-parts.css";

interface Props {
  plan: Plan;
  step: Step;
  notes: Listed[];
  /** The note the step checks. */
  checks: Listed | undefined;
  running: Running[];
  /** Space plays the videos. */
  keys: boolean;
  onNote: (note: Listed) => void;
  onStep: (key: string) => void;
}

/** What a step takes, in the order it happens: the menu, the wait, what you should see, and your note about it. */
export function StepParts(props: Props) {
  const { step, checks } = props;
  if (step.menu.length === 0 && !step.wait && step.see.length === 0 && !checks) return null;
  return (
    <ol className="step-parts">
      {step.menu.length > 0 && (
        <Part kind="menu" name="In the menu">
          <MenuPath menu={step.menu} />
        </Part>
      )}
      {step.wait && (
        <Part kind="wait" name="Wait">
          <p>
            <Words text={capital(step.wait)} />
          </p>
        </Part>
      )}
      {step.see.length > 0 && (
        <Part kind="see" name="You should see">
          {step.see.map((words, index) => (
            <p key={index}>
              <Words text={capital(words)} />
            </p>
          ))}
        </Part>
      )}
      {checks && <NoteAtStep {...props} checks={checks} />}
    </ol>
  );
}

const Part = ({ kind, name, children }: { kind: "menu" | "wait" | "see"; name: string; children: ReactNode }) => (
  <li>
    <PartDots kind={kind} />
    <h2>
      <span className="caps">{name}</span>
    </h2>
    {children}
  </li>
);
