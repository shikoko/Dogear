import { CrossDots, TickDots } from "./dots";
import { saidYes } from "./lib/ways";
import type { Answer } from "./planApi";
import "./styles/pixel-button.css";
import "./styles/verdict.css";

interface Props {
  /** F and W do the same, so they're on the buttons. */
  keys?: boolean;
  /** Another key than F. */
  first?: string;
  /** What the buttons say. */
  words?: [string, string];
  /** What you answered before. */
  answer?: "fixed" | "wrong";
  onFixed: () => void;
  onWrong: () => void;
}

/** The two answers to a fix, crumbling into pixels on the left. */
export const Verdict = ({ keys = false, first = "F", words = ["Fixed", "Still wrong"], answer, onFixed, onWrong }: Props) => (
  <>
    {/* After the first click of a double click, the button can be on the next note. */}
    <button
      type="button"
      className="pixel verdict fixed"
      aria-keyshortcuts={keys ? first : undefined}
      aria-pressed={answer && answer === "fixed"}
      onClick={(event) => event.detail < 2 && onFixed()}
    >
      <TickDots /> <span className="caps">{words[0]}</span> {keys && <kbd aria-hidden="true">{first}</kbd>}
    </button>
    <Wrong keys={keys} words={words[1]} pressed={answer && answer === "wrong"} onClick={onWrong} />
  </>
);

interface WrongProps {
  keys: boolean;
  words: string;
  pressed: boolean | undefined;
  onClick: () => void;
}

const Wrong = ({ keys, words, pressed, onClick }: WrongProps) => (
  <button
    type="button"
    className="pixel verdict wrong"
    aria-keyshortcuts={keys ? "W" : undefined}
    aria-pressed={pressed}
    onClick={onClick}
  >
    <CrossDots /> <span className="caps">{words}</span> {keys && <kbd aria-hidden="true">W</kbd>}
  </button>
);

interface YesNoProps {
  answer: Answer | undefined;
  onYes: (yes: boolean) => void;
  onWrong: () => void;
}

/** The answers to a step's question. Something can still be wrong instead. */
export const YesNo = ({ answer, onYes, onWrong }: YesNoProps) => (
  <>
    {([true, false] as const).map((yes) => (
      <button
        type="button"
        className="pixel either-way"
        key={String(yes)}
        aria-keyshortcuts={yes ? "Y" : "N"}
        aria-pressed={answer && saidYes(answer) === yes}
        onClick={(event) => event.detail < 2 && onYes(yes)}
      >
        <span className="caps">{yes ? "Yes" : "No"}</span> <kbd aria-hidden="true">{yes ? "Y" : "N"}</kbd>
      </button>
    ))}
    <Wrong keys words="Wrong" pressed={answer && answer.verdict === "wrong"} onClick={onWrong} />
  </>
);
