import { useState } from "react";
import { PlayDots, StopDots } from "./dots";
import { isReady, nextToRun, runOf, silence, toRun } from "./lib/runs";
import type { Plan, Step } from "./planApi";
import { Printed } from "./Printed";
import { type Runs, stopCommand } from "./runApi";
import { HowItWent, RunDots } from "./RunState";
import { useNow } from "./useNow";
import { WhereCode } from "./WhereCode";
import "./styles/pixel-button.css";
import "./styles/run.css";

interface Props {
  plan: Plan;
  step: Step;
  runs: Runs | null;
  change: (asked: Promise<void>) => Promise<boolean>;
  onRun: (command: string) => void;
}

/** The commands of a step that Dogear can run, each with its button, or how it went. */
export function RunCards({ commands, ...props }: { commands: string[] } & Props) {
  const { plan, step, runs, change } = props;
  const asks = runs && !runs.folder && toRun(step)[0] === commands[0];
  return (
    <>
      {asks && <WhereCode project={plan.project} suggested={runs.suggested} change={change} />}
      {commands.map((command, index) => (
        <RunCard key={index} command={command} {...props} />
      ))}
    </>
  );
}

function RunCard({ plan, step, command, runs, change, onRun }: { command: string } & Props) {
  const run = runOf(runs, step, command);
  const running = run?.state === "running";
  const isNext = nextToRun(runs, step) === command;
  const now = useNow(running);
  /** One that worked takes only its line, once another one ran after it. */
  const old = run?.state === "worked" && toRun(step).some((it) => (runOf(runs, step, it)?.number ?? 0) > run.number);
  const [shown, setShown] = useState(false);
  return (
    <>
      <div className={`runner is-${run?.state ?? "ready"}`}>
        <div className="line" data-next-to-run={isNext || undefined}>
          {run && <RunDots state={run.state} />}
          <code>{command}</code>
          <span className="end">
            {run && <HowItWent run={run} now={now} />}
            {!run && runs?.folder && !runs.known.includes(command) && <span className="first">First time</span>}
            {old && run.lines > 0 && (
              <button type="button" className="quiet" aria-expanded={shown} onClick={() => setShown(!shown)}>
                <span className="caps">{shown ? "Hide" : "Show"}</span>
              </button>
            )}
            {running && (
              <button type="button" className="quiet" onClick={() => void change(stopCommand())}>
                <StopDots /> <span className="caps">Stop</span>
              </button>
            )}
            {!running && runs?.folder && (
              <button
                type="button"
                className={run ? "quiet" : isNext ? "pixel accent" : "pixel"}
                aria-label={run ? `Run ${command} again` : `Run ${command}`}
                aria-keyshortcuts={isNext ? "R" : undefined}
                title={runs.running && `${runs.running} is still running`}
                disabled={!isReady(runs)}
                onClick={() => onRun(command)}
              >
                {!run && <PlayDots />}
                <span className="caps">{run ? "Again" : "Run"}</span>
                {isNext && <kbd aria-hidden="true">R</kbd>}
              </button>
            )}
          </span>
        </div>
        {run && (!old || shown) && <Printed key={`${run.number} ${running}`} plan={plan} run={run} change={change} />}
      </div>
      {running && (
        <p className="run-note">
          {(runs && silence(runs, now)) || "You can go on to another step or close this window. It keeps running."}
        </p>
      )}
      {run?.state === "failed" && <p className="run-note">Claude gets this with your results.</p>}
    </>
  );
}
