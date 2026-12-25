import type { ReactNode } from "react";
import type { Listed, Running } from "./api";
import { Commands } from "./Command";
import { CopyButton } from "./CopyButton";
import { PartDots, StepDots } from "./dots";
import { capital, keyAt, linesOf } from "./lib/plans";
import { MenuPath } from "./MenuPath";
import { NoteAtStep, NoteGone } from "./NoteAtStep";
import { Places } from "./Places";
import type { Part, Plan, Step } from "./planApi";
import type { Runs } from "./runApi";
import { RunCards } from "./RunCard";
import type { Numbers } from "./useNumbers";
import { Words } from "./Words";
import "./styles/step-parts.css";

interface Props {
  plan: Plan;
  step: Step;
  notes: Listed[];
  /** The note the step checks. */
  checks: Listed | undefined;
  running: Running[];
  runs: Runs | null;
  change: (asked: Promise<void>) => Promise<boolean>;
  onRun: (command: string) => void;
  /** The commands that the app runs, and the places it takes you to. */
  numbers: Numbers;
  /** Space plays the videos. */
  keys: boolean;
  onNote: (note: Listed) => void;
  onStep: (key: string) => void;
}

/** What a step takes, in the order it happens: what to do, the wait, what you should see, and your note about it. */
export function StepParts(props: Props) {
  const { step, checks, numbers } = props;
  if (step.parts.length === 0 && !step.note && !step.asks) return null;
  return (
    <ol className="step-parts">
      {step.parts.length > 0 && step.commands.length > 0 && <ToCopy commands={step.commands} from={1} numbers={numbers} />}
      {linesOf(step).map((line, index) => (
        <Line key={index} line={line} {...props} />
      ))}
      {checks ? <NoteAtStep {...props} checks={checks} /> : step.note && <NoteGone {...props} />}
      {step.asks && (
        <li className="do">
          <PartDots kind="asks" />
          <p>
            <Words text={step.asks} />
          </p>
        </li>
      )}
    </ol>
  );
}

function Line({ line, ...props }: { line: Part[] } & Props) {
  const [{ what, text, menu, commands }] = line as [Part];
  const toRun = line.filter((part) => part.what === "run").flatMap((part) => part.commands);
  const to = line.filter((part) => part.what === "there");
  const places = to[0] && <Places from={keyAt(props.step, to[0])} count={to.length} numbers={props.numbers} />;
  const own = { commands, from: keyAt(props.step, line[0] as Part), numbers: props.numbers };
  if (what === "menu") {
    return (
      <Named kind="menu" name="In the menu">
        <MenuPath menu={menu} />
      </Named>
    );
  }
  if (what === "there") {
    return (
      <Named kind="there" name="Where to go">
        {places}
      </Named>
    );
  }
  if (what === "run") {
    return (
      <Named kind="run" name={toRun.length > 1 ? "Commands" : "Command"}>
        <RunCards commands={toRun} {...props} />
      </Named>
    );
  }
  if (what === "do") {
    const cards = toRun.length > 0 && <RunCards commands={toRun} {...props} />;
    if (!text) return <ToCopy {...own}>{cards}</ToCopy>;
    const kind = commands.length > 0 || cards ? "run" : places ? "there" : "do";
    return (
      <li className="do">
        <PartDots kind={kind} />
        <p>
          <Words text={capital(text)} />
        </p>
        <Commands {...own} />
        {places}
        {cards}
      </li>
    );
  }
  if (what === "commit" && commands.length > 0) return <CommitOn part={line[0] as Part} runs={props.runs} />;
  if (what === "message") {
    return (
      <Named kind="message" name="What to write">
        <Commands {...own} />
      </Named>
    );
  }
  return (
    <Named kind={what} name={{ wait: "Wait", see: "You should see", files: "What goes in", commit: "Commit" }[what]}>
      {line.map((part, index) => (
        <p key={index}>
          <Words text={capital(part.text)} />
        </p>
      ))}
    </Named>
  );
}

/** The branch to commit on, and whether the code is on it. */
function CommitOn({ part, runs }: { part: Part; runs: Runs | null }) {
  const branch = part.commands.join();
  return (
    <Named kind="commit" name={part.new ? "Commit on a new branch" : "Commit on this branch"}>
      <div className="commit-on">
        <b>{branch}</b>
        <CopyButton key={branch} text={branch} what="the branch's name" />
      </div>
      {runs?.branch === branch && (
        <p className="now-on">
          <StepDots kind="done" small /> The code is on it already.
        </p>
      )}
      {runs?.branch && runs.branch !== branch && (
        <p className="now-on">
          The code is on <b>{runs.branch}</b> now.
        </p>
      )}
    </Named>
  );
}

/** Commands that don't say what they're for. */
const ToCopy = ({ children, ...own }: { children?: ReactNode } & Parameters<typeof Commands>[0]) => (
  <Named kind="run" name={own.commands.length > 1 ? "Commands" : "Command"}>
    <Commands {...own} />
    {children}
  </Named>
);

const Named = ({ kind, name, children }: { kind: Part["what"]; name: string; children: ReactNode }) => (
  <li>
    <PartDots kind={kind} />
    <h2>
      <span className="caps">{name}</span>
    </h2>
    {children}
  </li>
);
