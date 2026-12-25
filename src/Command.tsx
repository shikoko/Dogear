import { useState } from "react";
import { CopyDots, PlayDots, StepDots } from "./dots";
import { copyText } from "./lib/clipboard";
import { RunDots } from "./RunState";
import { type Numbers, SAID } from "./useNumbers";
import "./styles/in-app.css";

interface Props {
  commands: string[];
  /** The number of the first one, in the small box. */
  from: number;
  numbers: Numbers;
}

/** Commands for the app's own console. A click runs one in the app if it can do that, and copies it if it can't. */
export function Commands({ commands, from, numbers }: Props) {
  if (commands.length === 0) return null;
  const problems = new Set(commands.map((_, index) => numbers.why(from + index)).filter(Boolean));
  return (
    <>
      <div className="commands">
        {commands.map((text, index) =>
          numbers.runs(from + index) ? (
            <InApp key={index} text={text} number={from + index} numbers={numbers} />
          ) : (
            <Command key={index} text={text} />
          ),
        )}
      </div>
      {[...problems].map((why) => (
        <p className="why-not" role="alert" key={why}>
          {why}
        </p>
      ))}
    </>
  );
}

/** A command that the app runs. You stay in the notebook, so that you can go on with the next. */
function InApp({ text, number, numbers }: { text: string; number: number; numbers: Numbers }) {
  const went = numbers.went(number);
  return (
    <button
      type="button"
      className={went ? `command runs is-${went}` : "command runs"}
      title={`Run ${text} in the app`}
      aria-label={went ? SAID[went](text) : `Run ${text} in the app`}
      aria-busy={went === "running"}
      onClick={() => numbers.press(number)}
    >
      {went === "running" || went === "worked" ? <RunDots state={went} /> : <PlayDots />}
      <code>{text}</code>
    </button>
  );
}

/** A command, which a click copies. */
function Command({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className={copied ? "command is-done" : "command"}
      title={copied ? "Copied" : `Copy ${text}`}
      aria-label={copied ? `Copied ${text}` : `Copy ${text}`}
      onClick={() => void copyText(text).then(() => setCopied(true), () => setCopied(false))}
      // It may be the one you need again.
      onPointerLeave={() => setCopied(false)}
    >
      {copied ? <StepDots kind="done" /> : <CopyDots small />}
      <code>{text}</code>
    </button>
  );
}
