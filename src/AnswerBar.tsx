import type { ReactNode } from "react";
import { CopyDots } from "./dots";
import { LeftIcon, RightIcon } from "./icons";
import { sayingYes } from "./lib/ways";
import type { Answer, Plan, Step } from "./planApi";
import { StillWrong } from "./StillWrong";
import { Verdict, YesNo } from "./Verdict";
import "./styles/checking.css";
import "./styles/pixel-button.css";

interface Props {
  plan: Plan;
  step: Step;
  /** It checks a fix, so the answers are Fixed and Still wrong. */
  fix: boolean;
  /** You're typing what's wrong. */
  wrong: boolean;
  /** The results were copied, and nothing changed since. */
  copied: boolean;
  /** The answer to a question, as you've typed it. */
  reply: string;
  onAnswer: (answer: Answer | null, goOn: boolean) => void;
  onWrong: (wrong: boolean) => void;
  onSayWrong: (text: string) => Promise<void>;
  onCopy: () => void;
  onBack: (() => void) | undefined;
  onNext: (() => void) | undefined;
  /** The way back to where the step's note was made. */
  children?: ReactNode;
}

/** What you can say about a step, in the same place for each. */
export function AnswerBar(props: Props) {
  const { plan, step, fix, wrong, onAnswer, onWrong } = props;
  const answer = plan.answers[step.key];
  if (wrong) {
    return (
      <div className="answer">
        <StillWrong
          saves
          asks={fix ? "What's still wrong?" : "What's wrong?"}
          said={answer?.verdict === "wrong" ? answer.text : undefined}
          onSend={props.onSayWrong}
          onCancel={() => onWrong(false)}
        />
      </div>
    );
  }
  return (
    <div className="answer">
      <div className={answer || step.kind === "stop" ? "actions crowded" : "actions"}>
        {step.kind === "step" && step.asks && (
          <YesNo answer={answer} onYes={(yes) => onAnswer(sayingYes(yes), true)} onWrong={() => onWrong(true)} />
        )}
        {step.kind === "step" && !step.asks && (
          <Verdict
            keys
            first="Enter"
            words={fix ? ["Fixed", "Still wrong"] : ["Done", "Wrong"]}
            answer={answer && (answer.verdict === "wrong" ? "wrong" : "fixed")}
            onFixed={() => onAnswer({ verdict: "done" }, true)}
            onWrong={() => onWrong(true)}
          />
        )}
        {step.kind === "stop" && <CopyResults says="Copy results so far" copied={props.copied} onCopy={props.onCopy} />}
        {step.kind === "ask" && (
          <>
            <button
              type="button"
              className="pixel accent"
              disabled={!props.reply.trim()}
              onClick={() => onAnswer({ verdict: "done", text: props.reply }, true)}
            >
              <span className="caps">Next</span> <kbd aria-hidden="true">Enter</kbd>
            </button>
            <button type="button" className="quiet" onClick={() => onAnswer({ verdict: "skipped" }, true)}>
              {answer?.verdict === "skipped" ? "Skipped" : "Skip it"}
            </button>
          </>
        )}
        {step.kind === "stop" && (
          <button type="button" className="pixel" aria-keyshortcuts="G" onClick={() => onAnswer({ verdict: "done" }, true)}>
            <span className="caps">Claude said go on</span> <kbd aria-hidden="true">G</kbd>
          </button>
        )}
        {step.kind !== "ask" && answer && (
          <button type="button" className="quiet" title="Ctrl+Z" onClick={() => onAnswer(null, false)}>
            Undo
          </button>
        )}
        <span className="tail">
          {props.children}
          <Steer {...props} />
        </span>
      </div>
    </div>
  );
}

interface CopyProps {
  says: string;
  /** It's what to do now, and Enter does it. */
  main?: boolean;
  copied: boolean;
  onCopy: () => void;
}

export function CopyResults({ says, main = true, copied, onCopy }: CopyProps) {
  return (
    <button type="button" className={main ? "pixel accent" : "pixel"} aria-keyshortcuts={main ? "Enter" : undefined} onClick={onCopy}>
      <CopyDots />
      <span className="either">
        <span className="caps" aria-hidden={copied}>
          {says}
        </span>
        <span className="caps" aria-hidden={!copied}>
          Copied
        </span>
      </span>
      {main && <kbd aria-hidden="true">Enter</kbd>}
    </button>
  );
}

export const Steer = ({ onBack, onNext }: Pick<Props, "onBack" | "onNext">) => (
  <span className="arrows">
    <button type="button" title="Back (←)" aria-label="Back" disabled={!onBack} onClick={onBack}>
      <LeftIcon />
    </button>
    <button type="button" title="Next (→)" aria-label="Next step" disabled={!onNext} onClick={onNext}>
      <RightIcon />
    </button>
  </span>
);
