import { useState } from "react";
import * as api from "./api";
import { PartDots } from "./dots";
import { address } from "./lib/address";
import { copyText } from "./lib/clipboard";
import { answerable, copyResults, placeOf, stateOf, stepsOf, titleOf } from "./lib/plans";
import { type Answer, answerStep, goToStep, type Plan, writeOnStep } from "./planApi";
import { Reply } from "./Reply";
import { StepBoxParts } from "./StepBoxParts";
import { useKeys } from "./useKeys";
import { Words } from "./Words";
import "./styles/step-box.css";

interface Props {
  plan: Plan;
  /** The note that the step checks. */
  checks: api.Listed | null;
  /** The version of the app in front, if the plan is for another one. */
  otherVersion: string;
  /** What you typed as an answer and haven't saved. */
  draft: string | undefined;
  onDraft: (text: string) => void;
  /** Reads the plan again. */
  onChanged: () => Promise<void>;
  onClose: () => void;
}

/** The step you're on, in the small box over the app. Every key does what it says at the bottom. */
export function StepBox({ plan, checks, otherVersion, draft, onDraft, onChanged, onClose }: Props) {
  const [problem, setProblem] = useState("");
  const [copied, setCopied] = useState(false);
  const steps = stepsOf(plan);
  const step = steps.find((it) => it.key === plan.on);
  const at = step ? steps.indexOf(step) : steps.length;
  const back = steps[at - 1];
  const after = at < steps.length - 1 ? steps[at + 1]?.key : steps.every((it) => stateOf(plan, it) !== "open") ? "" : undefined;
  const fix = checks && answerable(checks);
  const file = checks && (checks.note.markedPicture || checks.note.picture);
  const picture = checks && file ? address(checks, file) : "";
  // The way through a menu takes the box's whole width, so the picture is small then.
  const large = picture && !step?.menu.length;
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
  const said = () => answer(reply.trim() ? { verdict: "done", text: reply } : { verdict: "skipped" });

  const keys: Record<string, () => void> = {
    arrowleft: () => back && go(back.key),
    arrowright: () => step && after !== undefined && go(after),
  };
  step?.commands.slice(0, 9).forEach((text, index) => (keys[index + 1] = () => command(text)));
  if (step?.kind === "step") {
    keys.enter = () => answer({ verdict: "done" });
    keys.w = () => void attempt(writeOnStep());
  } else {
    keys.enter = results;
    if (step) keys.g = () => answer({ verdict: "done" });
  }
  useKeys(keys);

  const place = !step ? "Test plan" : step.kind === "stop" ? "Stop" : placeOf(plan, step);
  const words = step ? titleOf(step) : "That's the whole plan";
  const version = otherVersion && `This is ${otherVersion}, and the plan is for ${plan.version}.`;
  return (
    <>
      <div className="middle">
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
            {step?.wait && (
              <span className="takes">
                <PartDots kind="wait" small />
                <span>
                  <Words text={step.wait} />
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
            {step && <StepBoxParts step={step} checks={checks} picture={large ? "" : picture} />}
          </div>
          {step?.kind === "ask" && <Reply key={step.key} text={reply} onText={onDraft} onSend={said} />}
          {step && step.commands.length > 0 && (
            <div className={step.commands.length > 3 ? "commands many" : "commands"}>
              {step.commands.slice(0, 9).map((text, index) => (
                <button
                  type="button"
                  className={text.length < 18 ? "command short" : "command"}
                  key={index}
                  title={text}
                  onClick={() => command(text)}
                >
                  <kbd>{index + 1}</kbd> <code>{text}</code>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      <footer>
        {(problem || version) && <span role="alert">{problem || version}</span>}
        {step?.kind === "step" && (
          <>
            <Key name="Enter" words={fix ? "Fixed" : "Done"} onClick={keys.enter} />
            <Key name="W" words={fix ? "Still wrong" : "Wrong"} onClick={keys.w} />
          </>
        )}
        {step?.kind === "ask" && <Key name={reply.trim() ? "Enter" : ""} words={reply.trim() ? "Next" : "Skip it"} onClick={said} />}
        {(!step || step.kind === "stop") && <Key name="Enter" words="Copy results" onClick={results} />}
        {step?.kind === "stop" && <Key name="G" words="Go on" onClick={keys.g} />}
        <Key name="Esc" words="Close" onClick={onClose} />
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
