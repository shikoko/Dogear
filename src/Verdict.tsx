import { CrossDots, TickDots } from "./dots";
import "./styles/pixel-button.css";
import "./styles/verdict.css";

interface Props {
  /** F and W do the same, so they're on the buttons. */
  keys?: boolean;
  /** What you answered before. */
  answer?: "fixed" | "wrong";
  onFixed: () => void;
  onWrong: () => void;
}

/** The two answers to a fix, crumbling into pixels on the left. */
export const Verdict = ({ keys = false, answer, onFixed, onWrong }: Props) => (
  <>
    {/* After the first click of a double click, the button can be on the next note. */}
    <button
      type="button"
      className="pixel verdict fixed"
      aria-keyshortcuts={keys ? "F" : undefined}
      aria-pressed={answer && answer === "fixed"}
      onClick={(event) => event.detail < 2 && onFixed()}
    >
      <TickDots /> <span className="caps">Fixed</span> {keys && <kbd aria-hidden="true">F</kbd>}
    </button>
    <button
      type="button"
      className="pixel verdict wrong"
      aria-keyshortcuts={keys ? "W" : undefined}
      aria-pressed={answer && answer === "wrong"}
      onClick={onWrong}
    >
      <CrossDots /> <span className="caps">Still wrong</span> {keys && <kbd aria-hidden="true">W</kbd>}
    </button>
  </>
);
