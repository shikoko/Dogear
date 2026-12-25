import type { ReactNode } from "react";
import type { Listed } from "./api";
import { BoxRuns } from "./BoxRuns";
import { PartDots } from "./dots";
import { capital, keyAt, linesOf, onlyWait } from "./lib/plans";
import { runOf, toRun } from "./lib/runs";
import { MenuPath } from "./MenuPath";
import type { Part, Step } from "./planApi";
import type { Runs } from "./runApi";
import { Words } from "./Words";

interface Props {
  step: Step;
  checks: Listed | null;
  /** The note's picture, if it isn't in the box already. */
  picture: string;
  onCommand: (text: string) => void;
  runs: Runs | null;
  onRun: (command: string) => void;
}

/** What a step takes, in the small box: what to do with its command beside it, what you should see, and your note. */
export function StepBoxParts({ step, checks, picture, onCommand, runs, onRun }: Props) {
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
            <BoxCommands commands={step.commands} from={1} onCommand={onCommand} />
          </div>
        </div>
      )}
      {lines.map((line, index) => (
        <Line key={index} line={line} from={keyAt(step, line[0])} onCommand={onCommand}>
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
  onCommand: Props["onCommand"];
  /** The commands that Dogear can run. */
  children: ReactNode;
}

function Line({ line, from, onCommand, children }: LineProps) {
  const [{ what, menu, commands, new: isNew }] = line;
  const hasCommand = what === "do" && line.some((part) => part.commands.length > 0);
  return (
    <div className={["menu", "wait", "see"].includes(what) ? "part" : "part run"}>
      <PartDots kind={hasCommand ? "run" : what} small />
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
          {what !== "run" && <BoxCommands commands={commands} from={from} onCommand={onCommand} />}
          {children}
        </div>
      )}
    </div>
  );
}

/** Each with the key that copies it, of which there are nine. */
export const BoxCommands = ({ commands, from, onCommand }: { commands: string[]; from: number; onCommand: Props["onCommand"] }) =>
  commands.length > 0 && (
    <div className={commands.length > 3 ? "commands many" : "commands"}>
      {commands.slice(0, 10 - from).map((text, index) => (
        <button
          type="button"
          className={text.length < 18 ? "command short" : "command"}
          key={index}
          title={text}
          onClick={() => onCommand(text)}
        >
          <kbd>{from + index}</kbd> <code>{text}</code>
        </button>
      ))}
    </div>
  );
