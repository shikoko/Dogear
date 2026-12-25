import type { Listed, Running } from "./api";
import { Commands } from "./Command";
import { StepDots } from "./dots";
import { numbersOf } from "./lib/numbers";
import { answerable, isAt, placeOf, sectionOf, titleOf } from "./lib/plans";
import { toRun } from "./lib/runs";
import { runningFor } from "./lib/version";
import { NoteCards } from "./NoteCards";
import type { Plan, Step } from "./planApi";
import type { Runs } from "./runApi";
import { RunsIn } from "./RunsIn";
import { StepParts } from "./StepParts";
import { useBeen } from "./useBeen";
import { useKeys } from "./useKeys";
import { useNumbers } from "./useNumbers";
import { Words } from "./Words";

interface Props {
  plan: Plan;
  step: Step;
  /** The note the step checks. */
  checks: Listed | undefined;
  /** The project's. */
  notes: Listed[];
  /** The ones you made while testing the plan. */
  made: Listed[];
  /** The versions of the apps that are running. */
  running: Running[];
  /** How the plan's commands went. */
  runs: Runs | null;
  change: (asked: Promise<void>) => Promise<boolean>;
  onRun: (command: string) => void;
  /** Space plays the videos, and T takes you to the next place. */
  keys: boolean;
  onNote: (note: Listed) => void;
  onStep: (key: string) => void;
}

/** What a step says, and everything there is to know about it. */
export function StepWords(props: Props) {
  const { plan, step, checks, made, running, onNote } = props;
  const section = sectionOf(plan, step);
  const last = plan.before[step.key];
  const words = titleOf(step);
  const cards = made.filter((it) => isAt(step, it) && it.id !== checks?.id);
  const numbers = useNumbers(plan.project, numbersOf(plan.project, step, checks, running), useBeen(plan, step));
  const next = numbers.next;
  useKeys(props.keys && next ? { t: () => numbers.press(next) } : null);
  const yours = runningFor(plan.project, plan.version, running);
  return (
    <>
      <div className="where">
        {step.kind === "stop" && <Label kind="stop" words="Stop" />}
        {step.kind === "ask" && <Label kind="ask" words="Claude asks" />}
        {step.kind === "step" && last && !(checks && answerable(checks)) && <Label kind="again" words="Test again" />}
        <small>
          {placeOf(plan, step)}
          {step.kind !== "ask" && section?.name && `, ${section.name}`}
        </small>
      </div>
      {words && (
        <h1 className={words.length > 90 ? "long" : undefined}>
          <Words text={words} />
        </h1>
      )}
      {props.runs?.folder && toRun(step).length > 0 && <RunsIn plan={plan} runs={props.runs} change={props.change} />}
      {step.parts.length === 0 && <Commands commands={step.commands} from={1} numbers={numbers} />}
      {step.kind === "step" && yours.older && (
        <p className="update-first">
          This plan is for {plan.version}, and you&apos;re running {yours.versions}.
        </p>
      )}
      {step.kind === "stop" && <p className="lead">Claude wants to hear from you before you go on.</p>}
      {step.again && (
        <section>
          <h2>Why again</h2>
          <p>{step.again}</p>
        </section>
      )}
      <StepParts {...props} numbers={numbers} />
      {last && (
        <section>
          <h2>What you said last time{last.version && last.version !== plan.version && `, in ${last.version}`}</h2>
          <p>{last.text || { done: "It was fine.", wrong: "It was wrong.", skipped: "You skipped it." }[last.verdict]}</p>
        </section>
      )}
      {cards.length > 0 && (
        <section>
          <h2>{cards.length === 1 ? "A note you made here" : "Notes you made here"}</h2>
          <NoteCards notes={cards} onNote={onNote} />
        </section>
      )}
      {section?.about && step.kind !== "ask" && (
        <section className="about">
          <h2>About this part</h2>
          <p>{section.about}</p>
        </section>
      )}
    </>
  );
}

const Label = ({ kind, words }: { kind: "stop" | "ask" | "again"; words: string }) => (
  <span className={`status is-${kind}`}>
    <StepDots kind={kind} /> <span className="caps">{words}</span>
  </span>
);
