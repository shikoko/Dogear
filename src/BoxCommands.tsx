import { useEffect, useRef } from "react";
import { StepDots } from "./dots";
import { RunDots } from "./RunState";
import type { Numbers, Went } from "./useNumbers";
import "./styles/box-run.css";

/** The commands of a step in the small box, each with its number, of which there are nine. */
export const BoxCommands = ({ commands, from, numbers }: { commands: string[]; from: number; numbers: Numbers }) =>
  commands.length > 0 && (
    <div className={commands.length > 3 ? "commands many" : "commands"}>
      {commands.slice(0, 10 - from).map((text, index) => (
        <BoxCommand key={index} text={text} number={from + index} numbers={numbers} />
      ))}
    </div>
  );

const SAID: Record<Went, (text: string) => string> = {
  running: (text) => `Running ${text}`,
  worked: (text) => `${text} worked`,
  copied: (text) => `Copied ${text}`,
};

function BoxCommand({ text, number, numbers }: { text: string; number: number; numbers: Numbers }) {
  const [runs, went] = [numbers.runs(number), numbers.went(number)];
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // Its number works from further down too, and then you see how it goes, with the next one under it.
    if (went) void button.current?.scrollIntoView({ block: "center" });
  }, [went]);
  return (
    <button
      type="button"
      ref={button}
      className={["command", text.length < 18 && "short", runs && "runs", went && `is-${went}`].filter(Boolean).join(" ")}
      title={runs ? `Run ${text} in the app` : `Copy ${text}`}
      aria-label={went && SAID[went](text)}
      aria-busy={went === "running"}
      onClick={() => numbers.press(number)}
    >
      <kbd>{number}</kbd> <code>{text}</code>
      {(went === "running" || went === "worked") && <RunDots state={went} small />}
      {went === "copied" && (
        <>
          <StepDots kind="done" small /> <span className="took">Copied</span>
        </>
      )}
    </button>
  );
}
