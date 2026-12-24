import { CrossDots, TickDots } from "./dots";
import "./styles/verdict.css";

interface Props {
  onFixed: () => void;
  onWrong: () => void;
}

/** The two answers to a fix, crumbling into pixels on the left. */
export const Verdict = ({ onFixed, onWrong }: Props) => (
  <>
    {/* After the first click of a double click, the button can be on the next note. */}
    <button type="button" className="verdict fixed" onClick={(event) => event.detail < 2 && onFixed()}>
      <TickDots /> Fixed
    </button>
    <button type="button" className="verdict wrong" onClick={onWrong}>
      <CrossDots /> Still wrong
    </button>
  </>
);
