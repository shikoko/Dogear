import { useState } from "react";
import * as api from "./api";
import { PartDots } from "./dots";
import { address } from "./lib/address";
import { copyText } from "./lib/clipboard";
import { isElsewhere, nextToRun, toRun } from "./lib/runs";
import { runIfSeen } from "./lib/runIfSeen";
import { answerable, commandsOf, copyResults, onlyWait, placeOf, stateOf, stepsOf, titleOf } from "./lib/plans";
import { goThere, says, wayAt } from "./lib/there";
import { sayingYes } from "./lib/ways";
import { type Answer, answerStep, goToStep, type Plan, writeOnStep } from "./planApi";
import { Reply } from "./Reply";
import { BoxCommands, StepBoxParts } from "./StepBoxParts";
import { useKeys } from "./useKeys";
import { useRuns } from "./useRuns";
import { Wall } from "./Wall";
import { Words } from "./Words";
import "./styles/step-box.css";

interface Props {
  plan: Plan;
  /** The note that the step checks. */
  checks: api.Listed | null;
  /** The version of the app in front, if the plan is for another one. */
  otherVersion: string;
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
export function StepBox({ plan, checks, otherVersion, running, draft, onDraft, fresh, onChanged, onClose }: Props) {
  const [problem, setProblem] = useState("");
  const [copied, setCopied] = useState(false);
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
  const large = picture && !step?.parts.some((part) => ["menu", "do", "run"].includes(part.what));
  const wait = step && onlyWait(step);
  const reply = draft ?? plan.answers[plan.on]?.text ?? "";

  function attempt(asked: Promise<unknown>) {
    setProblem("");
    return asked.then(onChanged).catch((reason: unknown) => setProblem(String(reason)));
  }
  const answer = (given: Answer) => step && void attempt(answerStep(plan, step.key, given, true));
  const go = (key: string) => void attempt(goToStep(plan, key));
  // Then you're back in the app, to paste it there.
  const command = (text: string) => void copyText(text).then(onClose, (reason: unknown) => setProblem(String(reason)));
  const results = () => void attempt(copyResults(plan).then(() => setCopied(true)));
  const run = (text: string) => step && void attempt(start(step.key, text));
  const said = () => answer(reply.trim() ? { verdict: "done", text: reply } : { verdict: "skipped" });

  const keys: Record<string, () => void> = {
    arrowleft: () => back && go(back.key),
    arrowright: () => step && after !== undefined && go(after),
  };
  if (step) commandsOf(step).slice(0, 9).forEach((text, index) => (keys[index + 1] = () => command(text)));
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
  const way = step && wayAt(plan.project, step, checks, running);
  // Then you're in the app, and the box is in the way.
  const take = () => way && void goThere(way).then(onClose, (reason: unknown) => setProblem(String(reason)));
  if (way) keys.t = () => (way.goes ? take() : command(way.command));
  // Enter never runs anything.
  const next = step && nextToRun(runs, step);
  if (next !== undefined) keys.r = () => runIfSeen(() => run(next));
  useKeys(keys);

  const place = !step ? "Test plan" : step.kind === "stop" ? "Stop" : placeOf(plan, step);
  const words = step ? titleOf(step) : "That's the whole plan";
  const branch =
    runs && step && toRun(step).length > 0 && isElsewhere(runs, plan) && `The code is on ${runs.branch}, and the plan is for ${plan.branch}.`;
  const version = otherVersion && `This is ${otherVersion}, and the plan is for ${plan.version}.`;
  const folder = runs?.problem && step && toRun(step).length > 0 && "Commands can't run now. Open the notebook to see why.";
  const alert = problem || folder || branch || version;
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
            <p>
              <Words text={words} />
            </p>
            {step?.again && <small>{step.again}</small>}
            {copied && <small role="status">Copied. Paste it to Claude.</small>}
            {step && <StepBoxParts step={step} checks={checks} picture={large ? "" : picture} onCommand={command} runs={runs} onRun={run} />}
          </div>
          {step?.kind === "ask" && <Reply key={step.key} text={reply} onText={onDraft} onSend={said} />}
          {step?.parts.length === 0 && <BoxCommands commands={step.commands} from={1} onCommand={command} />}
        </div>
      </div>
      <footer className={way ? "full" : undefined}>
        {alert && <span role="alert">{alert}</span>}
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
        {way && <Key name="T" words={says(way).short} onClick={keys.t} />}
        {/* There isn't room for its word beside all the others. */}
        <Key name="Esc" words={way ? "" : "Close"} label={way ? "Close" : undefined} onClick={onClose} />
        <span className="end">
          <Key name="←" label="Back" onClick={back && keys.arrowleft} />
          <Key name="→" label="Next step" onClick={step && after !== undefined ? keys.arrowright : undefined} />
        </span>
      </footer>
    </>
  );
}

/** A key and what it does, which a click does too. */
function Key({ name, words, label, onClick }: { name: string; words?: string; label?: string; onClick: (() => void) | undefined }) {
  return (
    <button
      type="button"
      className="switch"
      aria-label={label}
      disabled={!onClick}
      // The caret stays where you're typing.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
    >
      {name && <kbd>{name}</kbd>} {words}
    </button>
  );
}
