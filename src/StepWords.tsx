import type { Listed, Running } from "./api";
import { Command } from "./Command";
import { StepDots } from "./dots";
import { UpdateFirst, WhereFixed } from "./FixVersion";
import { answerable, inParts, placeOf, sectionOf } from "./lib/plans";
import { runningFor } from "./lib/version";
import type { Plan, Step } from "./planApi";
import { NoteCards } from "./NoteCards";
import { StatusLabel } from "./StatusLabel";
import { Tries } from "./Tries";

interface Props {
  plan: Plan;
  step: Step;
  /** The note the step checks. */
  checks: Listed | undefined;
  /** The ones you made while testing the plan. */
  notes: Listed[];
  /** The versions of the apps that are running. */
  running: Running[];
  onNote: (note: Listed) => void;
}

/** What a step says, and everything there is to know about it. */
export function StepWords({ plan, step, checks, notes, running, onNote }: Props) {
  const section = sectionOf(plan, step);
  const last = plan.before[step.key];
  const fix = checks && answerable(checks) ? checks : undefined;
  // What it checks is shown in full if there's a fix, and as one of these if there isn't.
  const cards = [...notes.filter((it) => it.note.step === step.key), ...(checks ? [checks] : [])].filter(
    (it, index, all) => it.id !== fix?.id && all.findIndex((other) => other.id === it.id) === index,
  );
  const yours = runningFor(plan.project, plan.version, running);
  return (
    <>
      <div className="where">
        {step.kind === "stop" && <Label kind="stop" words="Stop" />}
        {step.kind === "ask" && <Label kind="ask" words="Claude asks" />}
        {step.kind === "step" && last && !fix && <Label kind="again" words="Test again" />}
        {fix && <StatusLabel status={fix.note.status} />}
        <small>
          {placeOf(plan, step)}
          {step.kind !== "ask" && section?.name && `, ${section.name}`}
        </small>
      </div>
      {step.text && (
        <h1 className={step.text.length > 90 ? "long" : undefined}>
          {inParts(step.text).map(({ words, code }, index) => (code ? <code key={index}>{words}</code> : words))}
        </h1>
      )}
      {step.commands.length > 0 && (
        <div className="commands">
          {step.commands.map((command, index) => (
            <Command key={index} text={command} />
          ))}
        </div>
      )}
      {step.kind === "step" && yours.older && (
        <p className="update-first">
          This plan is for {plan.version}, and you&apos;re running {yours.versions}.
        </p>
      )}
      {fix && !yours.older && <UpdateFirst listed={fix} apps={running} />}
      {step.kind === "stop" && <p className="lead">Claude wants to hear from you before you go on.</p>}
      {section?.about && step.kind !== "ask" && <p className="lead">{section.about}</p>}
      {step.again && (
        <section>
          <h2>Why again</h2>
          <p>{step.again}</p>
        </section>
      )}
      {fix && (
        <>
          <Tries listed={fix} />
          <section>
            <h2>What Claude changed</h2>
            <p>{fix.note.fix}</p>
            <WhereFixed listed={fix} apps={running} />
          </section>
        </>
      )}
      {last && (
        <section>
          <h2>What you said last time{last.version && last.version !== plan.version && `, in ${last.version}`}</h2>
          <p>{last.text || { done: "It was fine.", wrong: "It was wrong.", skipped: "You skipped it." }[last.verdict]}</p>
        </section>
      )}
      {cards.length > 0 && (
        <section>
          <h2>{cards.length === 1 ? "Your note" : "Your notes"}</h2>
          <NoteCards notes={cards} onNote={onNote} />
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
