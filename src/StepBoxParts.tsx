import type { ReactNode } from "react";
import type { Listed } from "./api";
import { BoxCommands } from "./BoxCommands";
import { BoxRuns } from "./BoxRuns";
import { PartDots } from "./dots";
import { capital, keyAt, linesOf, onlyWait } from "./lib/plans";
import { runOf, toRun } from "./lib/runs";
import { MenuPath } from "./MenuPath";
import type { Part, Step } from "./planApi";
import type { Runs } from "./runApi";
import type { Numbers } from "./useNumbers";
import { Words } from "./Words";

interface Props {
  step: Step;
  checks: Listed | null;
  /** The note's picture, if it isn't in the box already. */
  picture: string;
  numbers: Numbers;
  runs: Runs | null;
  onRun: (command: string) => void;
}

/** What a step takes, in the small box: what to do with its command beside it, what you should see, and your note. */
export function StepBoxParts({ step, checks, picture, numbers, runs, onRun }: Props) {
  // What a command says while it runs, or when it failed, takes the place of what you should see after it.
  const isOn = toRun(step).some((command) => ["running", "failed"].includes(runOf(runs, step, command)?.state ?? ""));
  // The wait is beside the step's number.
  const lines = linesOf(step).filter(([part]) => part !== onlyWait(step) && !(isOn && part.what === "see"));
  return (
    <>
      {step.parts.length > 0 && step.commands.length > 0 && (
        <div className="part run">
          <PartDots kind="run" small />
          <div>
            <BoxCommands commands={step.commands} from={1} numbers={numbers} />
          </div>
        </div>
      )}
      {lines.map((line, index) => (
        <Line key={index} line={line} from={keyAt(step, line[0])} numbers={numbers}>
          <BoxRuns commands={line.filter((part) => part.what === "run").flatMap((part) => part.commands)} step={step} runs={runs} onRun={onRun} />
        </Line>
      ))}
      {step.asks && (
        <div className="part asks">
          <PartDots kind="asks" small />
          <p>
            <Words text={step.asks} />
          </p>
        </div>
      )}
      {checks && (
        <div className="yours">
          {picture && <img src={picture} alt="The window when you made this note" />}
          <p>
            <span>{checks.note.text}</span>
            {picture && checks.note.fix && <small>{checks.note.fix}</small>}
          </p>
        </div>
      )}
    </>
  );
}

interface LineProps {
  line: [Part, ...Part[]];
  from: number;
  numbers: Numbers;
  /** The commands that Dogear can run. */
  children: ReactNode;
}

function Line({ line, from, numbers, children }: LineProps) {
  const [{ what, menu, commands, new: isNew }] = line;
  const has = (kind: Part["what"]) => line.some((part) => part.what === kind && part.commands.length > 0);
  const kind = what !== "do" ? what : has("do") || has("run") ? "run" : has("there") ? "there" : "do";
  // A place is only in a line of its own, or in one without a command, so its number is the line's too.
  const places = line.slice(1).flatMap((part) => (part.what === "there" ? part.commands : []));
  return (
    <div className={["menu", "wait", "see"].includes(what) ? "part" : "part run"}>
      <PartDots kind={kind} small />
      {what === "menu" ? (
        <MenuPath menu={menu} />
      ) : (
        <div>
          {what === "commit" && commands.length > 0 && <p>{isNew ? "On a new branch" : "On this branch"}</p>}
          {line
            .filter((part) => part.text)
            .map((part, index) => (
              <p key={index}>
                <Words text={capital(part.text)} />
              </p>
            ))}
          {what !== "run" && <BoxCommands commands={[...commands, ...places]} from={from} numbers={numbers} />}
          {children}
        </div>
      )}
    </div>
  );
}
