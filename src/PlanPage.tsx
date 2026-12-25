import { useState } from "react";
import type { Listed, Running } from "./api";
import { AnswerBar } from "./AnswerBar";
import { answerable, checkedAt, copyResults, draftAt, left, madeOn, stateOf, stepsOf } from "./lib/plans";
import { nextToRun } from "./lib/runs";
import { runIfSeen } from "./lib/runIfSeen";
import { wayAt } from "./lib/there";
import { sayingYes } from "./lib/ways";
import { type Answer, answerStep, deletePlan, endPlan, goToStep, type Plan, type Step, wrongAtStep } from "./planApi";
import { PlanBar } from "./PlanBar";
import { PlanEnd } from "./PlanEnd";
import { PlanIntro } from "./PlanIntro";
import { Reply } from "./Reply";
import { SoFar } from "./SoFar";
import { StepList } from "./StepList";
import { StepWords } from "./StepWords";
import { TakeMeThere } from "./TakeMeThere";
import { useKeys } from "./useKeys";
import { useRuns } from "./useRuns";
import { useSameStep } from "./useSameStep";
import "./styles/open-note.css";
import "./styles/plan.css";

interface Props {
  plan: Plan;
  /** The project's other plans. */
  others: Plan[];
  /** The plan to go on with. */
  next?: Plan | undefined;
  /** Goes on with it, or to Home. */
  onNext: () => void;
  notes: Listed[];
  /** The versions of the apps that are running. */
  running: Running[];
  change: (asked: Promise<void>) => Promise<boolean>;
  onPlan: (plan: Plan) => void;
  onNote: (note: Listed) => void;
}

/** A test plan: its steps, and the one you're on. */
export function PlanPage({ plan, others, next, onNext, notes, running, change, onPlan, onNote }: Props) {
  const [on, setOn] = useStep(plan, change);
  const [atIntro, setIntro] = useIntro(plan, on === "");
  const [wrong, setWrong] = useState(false);
  /** The plan as it was when you copied the results. Any new answer makes them old. */
  const [copied, setCopied] = useState("");
  /** What you typed and haven't saved, by the steps' keys. */
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  /** There was something left when you opened it, so its end is news. */
  const [fresh] = useState(left(plan) > 0);

  const { runs, start } = useRuns(plan);

  const steps = stepsOf(plan);
  const step = atIntro ? undefined : (steps.find((it) => it.key === on) ?? steps.find((it) => it.was.includes(on)));
  const same = useSameStep(step);
  const at = step ? steps.indexOf(step) : steps.length;
  const checks = step && checkedAt(plan, step, notes);
  const before = steps[at - 1];
  // The end is only there once every step has an answer, or you ended the plan.
  const over = plan.ended || left(plan) === 0;
  const after = at < steps.length - 1 ? steps[at + 1]?.key : over ? "" : undefined;
  const isCopied = copied === answersOf(plan);
  // Before the first step is the page about the plan, unless it's over.
  const back = before ? () => go(before.key) : over ? undefined : () => setIntro(true);

  function go(key: string) {
    setWrong(false);
    setIntro(false);
    setOn(key);
  }

  function answer(to: Step, given: Answer | null, goOn: boolean) {
    setWrong(false);
    return change(answerStep(plan, to.key, given, goOn));
  }

  async function copy() {
    if (await change(copyResults(plan))) setCopied(answersOf(plan));
  }

  function end() {
    setWrong(false);
    void change(endPlan(plan, !plan.ended));
  }

  // What you said the last time is a start, if the question is asked again.
  const reply = draftAt(drafts, step) ?? plan.answers[on]?.text ?? plan.before[on]?.text ?? "";
  const done = () => step && void answer(step, { verdict: "done" }, true);
  const keys: Record<string, () => void> = {
    arrowleft: () => !atIntro && back?.(),
    arrowright: () => after !== undefined && step && go(after),
  };
  if (atIntro) keys.enter = keys.arrowright = () => go(plan.on);
  if (step?.kind === "stop") {
    keys.enter = () => void copy();
    keys.g = () => done();
  }
  if (step?.kind === "step") {
    if (step.asks) {
      keys.y = () => void answer(step, sayingYes(true), true);
      keys.n = () => void answer(step, sayingYes(false), true);
    } else keys.enter = () => done();
    keys.w = () => setWrong(true);
    if (stateOf(plan, step) !== "open") keys["ctrl+z"] = () => void answer(step, null, false);
  }
  const toRun = step && nextToRun(runs, step);
  if (step && toRun !== undefined) keys.r = () => runIfSeen(() => void change(start(step.key, toRun)));
  useKeys(wrong || plan.unreadable ? null : keys);

  const ofProject = notes.filter((it) => it.project === plan.project);
  return (
    <div className="plan">
      <PlanBar
        plan={plan}
        notes={notes}
        on={atIntro ? "" : on}
        // At the end, the button to end it is beside the results.
        ends={atIntro || !!step || plan.ended}
        onStep={go}
        onEnd={end}
        onDelete={() => void change(deletePlan(plan))}
      />
      {atIntro && <PlanIntro plan={plan} notes={notes} running={running} onStart={() => go(plan.on)} />}
      {!atIntro && !step && !plan.unreadable && (
        <PlanEnd
          plan={plan}
          notes={ofProject}
          next={next}
          fresh={fresh}
          copied={isCopied}
          onCopy={() => void copy()}
          onNext={onNext}
          onEnd={end}
          onBack={back}
          onNote={onNote}
        />
      )}
      {(step || plan.unreadable) && (
        <div className="both">
          <StepList
            plan={plan}
            others={others}
            notes={notes}
            on={on}
            copied={isCopied}
            onCopy={() => void copy()}
            onStep={go}
            // Ticking the step you're on goes to the next, as its button does.
            onTick={(it, ticked) => void answer(it, ticked ? { verdict: "done" } : null, ticked && it.key === on)}
            onPlan={onPlan}
          />
          <main className="open">
            <div className="body" key={`${same} words`}>
              {plan.unreadable && (
                <>
                  <h1>This plan can&apos;t be read</h1>
                  <p role="alert">{plan.unreadable}</p>
                </>
              )}
              {!plan.unreadable && step && (
                <StepWords
                  plan={plan}
                  step={step}
                  checks={checks}
                  notes={notes}
                  made={madeOn(plan, notes)}
                  running={running}
                  runs={runs}
                  change={change}
                  onRun={(command) => void change(start(step.key, command))}
                  keys={!wrong}
                  onNote={onNote}
                  onStep={go}
                />
              )}
              {step?.kind === "ask" && (
                <Reply
                  text={reply}
                  onText={(text) => setDrafts({ ...drafts, [on]: text })}
                  onSend={() => void answer(step, { verdict: "done", text: reply }, true)}
                />
              )}
              {!plan.unreadable && step?.kind === "stop" && <SoFar plan={plan} notes={ofProject} onNote={onNote} />}
            </div>
            {!plan.unreadable && step && (
              <AnswerBar
                key={`${same} answer`}
                plan={plan}
                step={step}
                fix={!!checks && answerable(checks)}
                wrong={wrong}
                copied={isCopied}
                reply={reply}
                onAnswer={(given, goOn) => void answer(step, given, goOn)}
                onWrong={setWrong}
                onSayWrong={async (text) => {
                  if (await change(wrongAtStep(plan, step.key, text))) setWrong(false);
                }}
                onCopy={() => void copy()}
                onBack={back}
                onNext={after !== undefined ? () => go(after) : undefined}
              >
                {step && <TakeMeThere way={wayAt(plan.project, step, checks, running)} change={change} keys={!wrong} />}
              </AnswerBar>
            )}
          </main>
        </div>
      )}
    </div>
  );
}

/** Whether to show the page about the plan: until you begin, and when you go back to it. */
function useIntro(plan: Plan, atEnd: boolean) {
  const [begun, setBegun] = useState(plan.begun);
  const [intro, setIntro] = useState(!plan.begun);
  if (plan.begun !== begun) {
    setBegun(plan.begun);
    // You began in the small box, or there's a new version. That one only gets its page now if you had nothing left to do.
    if (plan.begun || atEnd) setIntro(!plan.begun);
  }
  return [intro && left(plan) > 0 && !plan.ended && !plan.unreadable, setIntro] as const;
}

/** The step that's showing. The small box over the app can move it too, so it follows the plan. */
function useStep(plan: Plan, change: Props["change"]) {
  const [on, setOn] = useState(plan.on);
  const [seen, setSeen] = useState(plan.on);
  /** Where you're going, until the plan says so too. Without it, a quick ← ← would jump back for a moment. */
  const [going, setGoing] = useState<string | null>(null);
  if (plan.on !== seen) {
    setSeen(plan.on);
    if (going === null || going === plan.on) setOn(plan.on);
  }
  function go(key: string) {
    setOn(key);
    setGoing(key);
    void change(goToStep(plan, key)).then(() => setGoing((now) => (now === key ? null : now)));
  }
  return [on, go] as const;
}

/** Changes when any answer does. */
const answersOf = (plan: Plan) =>
  JSON.stringify([plan.name, stepsOf(plan).map((step) => [step.key, plan.answers[step.key]?.verdict, plan.answers[step.key]?.text])]);
