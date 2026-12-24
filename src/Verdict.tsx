import { CrossDots, TickDots } from "./dots";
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
    <button
      type="button"
      className="pixel verdict wrong"
      aria-keyshortcuts={keys ? "W" : undefined}
      aria-pressed={answer && answer === "wrong"}
      onClick={onWrong}
    >
      <CrossDots /> <span className="caps">{words[1]}</span> {keys && <kbd aria-hidden="true">W</kbd>}
    </button>
  </>
);
