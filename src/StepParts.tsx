import type { ReactNode } from "react";
import type { Listed, Running } from "./api";
import { Commands } from "./Command";
import { PartDots } from "./dots";
import { capital, linesOf } from "./lib/plans";
import { MenuPath } from "./MenuPath";
import { NoteAtStep } from "./NoteAtStep";
import type { Part, Plan, Step } from "./planApi";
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

/** What a step takes, in the order it happens: what to do, the wait, what you should see, and your note about it. */
export function StepParts(props: Props) {
  const { step, checks } = props;
  if (step.parts.length === 0 && !checks) return null;
  return (
    <ol className="step-parts">
      {step.parts.length > 0 && step.commands.length > 0 && <Run commands={step.commands} />}
      {linesOf(step).map((line, index) => (
        <Line key={index} line={line} />
      ))}
      {checks && <NoteAtStep {...props} checks={checks} />}
    </ol>
  );
}

function Line({ line }: { line: Part[] }) {
  const [{ what, text, menu, commands }] = line as [Part];
  if (what === "menu") {
    return (
      <Named kind="menu" name="In the menu">
        <MenuPath menu={menu} />
      </Named>
    );
  }
  if (what === "do") {
    if (!text) return <Run commands={commands} />;
    return (
      <li className="do">
        <PartDots kind={commands.length > 0 ? "run" : "do"} />
        <p>
          <Words text={capital(text)} />
        </p>
        <Commands commands={commands} />
      </li>
    );
  }
  return (
    <Named kind={what} name={what === "wait" ? "Wait" : "You should see"}>
      {line.map((part, index) => (
        <p key={index}>
          <Words text={capital(part.text)} />
        </p>
      ))}
    </Named>
  );
}

/** Commands that don't say what they're for. */
const Run = ({ commands }: { commands: string[] }) => (
  <Named kind="run" name={commands.length > 1 ? "Commands" : "Command"}>
    <Commands commands={commands} />
  </Named>
);

const Named = ({ kind, name, children }: { kind: "menu" | "run" | "wait" | "see"; name: string; children: ReactNode }) => (
  <li>
    <PartDots kind={kind} />
    <h2>
      <span className="caps">{name}</span>
    </h2>
    {children}
  </li>
);
