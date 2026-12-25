import type { Listed } from "./api";
import { PartDots } from "./dots";
import { capital, keyAt, linesOf, onlyWait } from "./lib/plans";
import { MenuPath } from "./MenuPath";
import type { Part, Step } from "./planApi";
import { Words } from "./Words";

interface Props {
  step: Step;
  checks: Listed | null;
  /** The note's picture, if it isn't in the box already. */
  picture: string;
  onCommand: (text: string) => void;
}

/** What a step takes, in the small box: what to do with its command beside it, what you should see, and your note. */
export function StepBoxParts({ step, checks, picture, onCommand }: Props) {
  // That one is beside the step's number.
  const lines = linesOf(step).filter(([part]) => part !== onlyWait(step));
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
        <Line key={index} line={line} from={keyAt(step, line[0])} onCommand={onCommand} />
      ))}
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

function Line({ line, from, onCommand }: { line: [Part, ...Part[]]; from: number; onCommand: Props["onCommand"] }) {
  const [{ what, menu, commands }] = line;
  return (
    <div className={what === "do" ? "part run" : "part"}>
      <PartDots kind={commands.length > 0 ? "run" : what} small />
      {what === "menu" ? (
        <MenuPath menu={menu} />
      ) : (
        <div>
          {line
            .filter((part) => part.text)
            .map((part, index) => (
              <p key={index}>
                <Words text={capital(part.text)} />
              </p>
            ))}
          <BoxCommands commands={commands} from={from} onCommand={onCommand} />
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
