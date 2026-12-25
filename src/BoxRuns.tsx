import { countOf, isReady, nextToRun, runOf } from "./lib/runs";
import type { Step } from "./planApi";
import type { Run, Runs } from "./runApi";
import { HowItWent, RunDots } from "./RunState";
import { useNow } from "./useNow";
import "./styles/box-run.css";

/** A longer command isn't whole in the small box, so it can't run from there. */
const MOST_LETTERS = 120;
/** One that failed is told whole to Claude if it printed no more lines than this (run_words.rs). */
const WHOLE = 60;

interface Props {
  step: Step;
  runs: Runs | null;
  onRun: (command: string) => void;
}

/** The commands of a step in the small box: the next one with its key, and how the others went. */
export const BoxRuns = ({ commands, ...props }: { commands: string[] } & Props) =>
  commands.map((command, index) => <BoxRun key={index} command={command} {...props} />);

function BoxRun({ step, command, runs, onRun }: { command: string } & Props) {
  const run = runOf(runs, step, command);
  const now = useNow(run?.state === "running");
  if (run && run.state !== "stopped") {
    return (
      <>
        <span className={`box-run is-${run.state}`} title={command}>
          <RunDots state={run.state} small /> <HowItWent run={run} now={now} />
        </span>
        <Matters run={run} />
      </>
    );
  }
  if (command.length > MOST_LETTERS) return <small>This command is too long to show here. Run it in the notebook.</small>;
  if (runs && !runs.folder) {
    return (
      <>
        <code className="box-command">{command}</code>
        {nextToAsk(step) === command && <small>Open the notebook to say where the code is. It asks once.</small>}
      </>
    );
  }
  const isNext = nextToRun(runs, step) === command;
  return (
    <>
      {run && (
        <span className="box-run is-stopped">
          <RunDots state="stopped" small /> <HowItWent run={run} now={now} />
        </span>
      )}
      {isNext ? (
        <button type="button" className="command runs" aria-keyshortcuts="R" data-next-to-run onClick={() => onRun(command)}>
          <kbd>R</kbd> <code>{command}</code>
        </button>
      ) : (
        <code className="box-command" title={runs?.running && !isReady(runs) ? `${runs.running} is still running` : undefined}>
          {command}
        </code>
      )}
    </>
  );
}

const nextToAsk = (step: Step) => step.parts.find((part) => part.what === "run")?.commands[0];

/** The one line to know while it runs, or once it failed. */
function Matters({ run }: { run: Run }) {
  const { state, lines, excerpt } = run;
  if (state === "worked") return null;
  const failed = state === "failed";
  const line = (failed && excerpt.find((it) => it.error)) || excerpt.filter((it) => it.text.trim()).at(-1);
  const all = lines > WHOLE ? "Claude gets the errors" : lines > 1 ? `Claude gets all ${countOf(lines)}` : "Claude gets this";
  return (
    <div className="matters">
      {line && (
        <p className={line.error ? "last bad" : "last"} title={line.text}>
          {line.text}
        </p>
      )}
      <small>{failed ? `${all} with your results.` : "Close this if you like. It keeps running."}</small>
    </div>
  );
}
