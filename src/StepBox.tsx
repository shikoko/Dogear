import { useState } from "react";
import * as api from "./api";
import { BoxCommands } from "./BoxCommands";
import { PartDots, RunningDots } from "./dots";
import { address } from "./lib/address";
import { copyText } from "./lib/clipboard";
import { numbersOf } from "./lib/numbers";
import { isElsewhere, nextToRun, toRun } from "./lib/runs";
import { runIfSeen } from "./lib/runIfSeen";
import { answerable, copyResults, onlyWait, placeOf, stateOf, stepsOf, titleOf } from "./lib/plans";
import { goThere, says, type Way, wayAt } from "./lib/there";
import { isOlder } from "./lib/version";
import { sayingYes } from "./lib/ways";
import { NoKeys } from "./NoKeys";
import { type Answer, answerStep, backToApp, goToStep, type Plan, writeOnStep } from "./planApi";
import { Reply } from "./Reply";
import { StepBoxParts } from "./StepBoxParts";
import { useBeen } from "./useBeen";
import { useKeys } from "./useKeys";
import { useNumbers } from "./useNumbers";
import { useRuns } from "./useRuns";
import { Wall } from "./Wall";
import { Words } from "./Words";
import "./styles/step-box.css";

interface Props {
  plan: Plan;
  /** The note that the step checks. */
  checks: api.Listed | null;
  /** The version of the plan's app, if that's in front and says it. */
  version: string;
  /** What gives the box the keyboard back. Empty if nothing does. */
  shortcut: string;
  /** The apps that are running and tell Dogear about themselves. */
  running: api.Running[];
  /** What you typed as an answer and haven't saved. */
  draft: string | undefined;
  onDraft: (text: string) => void;
  /** There was something left when the box opened, so the end is news. */
  fresh: boolean;
  /** Reads the plan again. */
  onChanged: () => Promise<void>;
  onClose: () => void;
}

/** The step you're on, in the small box over the app. Every key does what it says at the bottom. */
export function StepBox({ plan, checks, version, shortcut, running, draft, onDraft, fresh, onChanged, onClose }: Props) {
  const [problem, setProblem] = useState("");
  const [copied, setCopied] = useState(false);
  /** The app was asked to take you there, and hasn't answered. */
  const [going, setGoing] = useState(false);
  const { runs, start } = useRuns(plan);
  const steps = stepsOf(plan);
  const step = steps.find((it) => it.key === plan.on);
  const at = step ? steps.indexOf(step) : steps.length;
  const back = steps[at - 1];
  const after = at < steps.length - 1 ? steps[at + 1]?.key : steps.every((it) => stateOf(plan, it) !== "open") ? "" : undefined;
  const fix = checks && answerable(checks);
  const file = checks && (checks.note.markedPicture || checks.note.picture);
  const picture = checks && file ? address(checks, file) : "";
  // The way through a menu, and what to do beside its command, take the box's whole width. The picture is small then.
  const large = picture && !step?.parts.some((part) => ["menu", "do", "run", "there"].includes(part.what));
  const wait = step && onlyWait(step);
  const numbered = step ? numbersOf(plan.project, step, checks, running) : [];
  const numbers = useNumbers(plan.project, numbered, useBeen(plan, step), setProblem);
  const reply = draft ?? plan.answers[plan.on]?.text ?? "";

  function attempt(asked: Promise<unknown>) {
    setProblem("");
    return asked.then(onChanged).catch((reason: unknown) => setProblem(String(reason)));
  }
  const answer = (given: Answer) => step && void attempt(answerStep(plan, step.key, given, true));
  const go = (key: string) => void attempt(goToStep(plan, key));
  const results = () => void attempt(copyResults(plan).then(() => setCopied(true)));
  const run = (text: string) => step && void attempt(start(step.key, text));
  const said = () => answer(reply.trim() ? { verdict: "done", text: reply } : { verdict: "skipped" });

  const keys: Record<string, () => void> = {
    arrowleft: () => back && go(back.key),
    arrowright: () => step && after !== undefined && go(after),
  };
  numbered.slice(0, 9).forEach((_, index) => (keys[index + 1] = () => numbers.press(index + 1)));
  if (step?.kind === "step") {
    if (step.asks) {
      keys.y = () => answer(sayingYes(true));
      keys.n = () => answer(sayingYes(false));
    } else keys.enter = () => answer({ verdict: "done" });
    keys.w = () => void attempt(writeOnStep());
  } else {
    keys.enter = results;
    if (step) keys.g = () => answer({ verdict: "done" });
  }
  /** T goes to the next place that the step has, or else to where you made the note. */
  const next = numbers.next;
  const toNote = step && wayAt(step, checks, running);
  const way = next === undefined ? toNote : numbers.way(next);
  // After the last thing to do here you're in the app, and the box is in the way.
  const isLast = numbered.length + (step ? toRun(step).length : 0) <= (next === undefined ? 0 : 1);
  async function take(there: Way) {
    if (going) return;
    setProblem("");
    setGoing(there.goes);
    try {
      await (there.goes ? goThere(there, !isLast) : copyText(there.command));
      if (isLast) onClose();
      else if (!there.goes) await backToApp();
    } catch (reason) {
      setProblem(String(reason));
    }
    setGoing(false);
  }
  if (next !== undefined) keys.t = () => numbers.press(next, isLast ? onClose : undefined);
  else if (toNote) keys.t = () => void take(toNote);
  // Enter never runs anything.
  const command = step && nextToRun(runs, step);
  if (command !== undefined) keys.r = () => runIfSeen(() => run(command));
  useKeys(keys);

  const place = !step ? "Test plan" : step.kind === "stop" ? "Stop" : placeOf(plan, step);
  const words = step ? titleOf(step) : "That's the whole plan";
  const branch =
    runs && step && toRun(step).length > 0 && isElsewhere(runs, plan) && `The code is on ${runs.branch}, and the plan is for ${plan.branch}.`;
  const older = isOlder(version, plan.version) && `This is ${version}, and the plan is for ${plan.version}.`;
  const folder = runs?.problem && step && toRun(step).length > 0 && "Commands can't run now. Open the notebook to see why.";
  const alert = problem || folder || branch || older;
  return (
    <>
      <div className="middle">
        {!step && <Wall shows="tick" draws={fresh} />}
        {large && (
          <div className="window">
            <img src={picture} alt="The window when you made this note" />
            <em>
              <span className="caps">{fix ? "Before" : "Your note"}</span>
            </em>
          </div>
        )}
        <div className={step?.kind === "stop" ? "now is-stop" : "now"}>
          <strong>
            <span>
              {place}
              {step && plan.before[step.key] && <b>, again</b>}
            </span>
            {step && step.of > 1 && (
              <b className="turn">
                Note {step.turn} of {step.of}
              </b>
            )}
            {wait && (
              <span className="takes">
                <PartDots kind="wait" small />
                <span>
                  <Words text={wait.text} />
                </span>
              </span>
            )}
          </strong>
          <div className={words.length > (large ? 60 : 110) ? "what long" : "what"}>
            {/* The box gets as tall as this (useFit.ts). */}
            <div className="all">
              <p>
                <Words text={words} />
              </p>
              {step?.again && <small>{step.again}</small>}
              {copied && <small role="status">Copied. Paste it to Claude.</small>}
              {step && <StepBoxParts step={step} checks={checks} picture={large ? "" : picture} numbers={numbers} runs={runs} onRun={run} />}
            </div>
          </div>
          {step?.kind === "ask" && <Reply key={step.key} text={reply} onText={onDraft} onSend={said} />}
          {step?.parts.length === 0 && <BoxCommands commands={step.commands} from={1} numbers={numbers} />}
        </div>
      </div>
      <footer className={way ? "full" : undefined}>
        {alert && <span role="alert">{alert}</span>}
        <NoKeys shortcut={shortcut} />
        {step?.kind === "step" && (
          <>
            {step.asks ? (
              <>
                <Key name="Y" words="Yes" onClick={keys.y} />
                <Key name="N" words="No" onClick={keys.n} />
              </>
            ) : (
              <Key name="Enter" words={fix ? "Fixed" : "Done"} onClick={keys.enter} />
            )}
            <Key name="W" words={fix ? "Still wrong" : "Wrong"} onClick={keys.w} />
          </>
        )}
        {step?.kind === "ask" && <Key name={reply.trim() ? "Enter" : ""} words={reply.trim() ? "Next" : "Skip it"} onClick={said} />}
        {(!step || step.kind === "stop") && <Key name="Enter" words="Copy results" onClick={results} />}
        {step?.kind === "stop" && <Key name="G" words="Go on" onClick={keys.g} />}
        {way && <Key name="T" words={says(way)} busy={going || (next !== undefined && numbers.went(next) === "running")} onClick={keys.t} />}
        <Key name="Esc" words="Close" onClick={onClose} />
        <span className="end">
          <Key name="←" label="Back" onClick={back && keys.arrowleft} />
          <Key name="→" label="Next step" onClick={step && after !== undefined ? keys.arrowright : undefined} />
        </span>
      </footer>
    </>
  );
}

interface KeyProps {
  name: string;
  words?: string;
  label?: string;
  /** It was pressed, and what it does takes a moment. */
  busy?: boolean;
  onClick: (() => void) | undefined;
}

/** A key and what it does, which a click does too. */
function Key({ name, words, label, busy, onClick }: KeyProps) {
  return (
    <button
      type="button"
      className="switch"
      aria-label={label}
      aria-busy={busy}
      disabled={!onClick}
      // The caret stays where you're typing.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
    >
      {name && <kbd>{busy ? <RunningDots small /> : name}</kbd>} {words}
    </button>
  );
}
