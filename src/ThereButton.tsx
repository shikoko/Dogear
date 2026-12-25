import { RunningDots, StepDots, ThereDots } from "./dots";
import { says, tells, type Way } from "./lib/there";
import { THERE, type Went } from "./useNumbers";
import "./styles/pixel-button.css";
import "./styles/there.css";

interface Props {
  way: Way;
  went: Went | undefined;
  /** T does the same. */
  isT: boolean;
  onClick: () => void;
}

/** Goes to a spot in the app, or copies the way there. It looks the same everywhere. */
export function ThereButton({ way, went, isT, onClick }: Props) {
  const copied = went === "copied";
  return (
    <button
      type="button"
      className={went === "worked" ? "pixel there is-worked" : "pixel there"}
      title={tells(way)}
      aria-label={went ? THERE[went](way) : says(way)}
      aria-keyshortcuts={isT ? "T" : undefined}
      aria-busy={went === "running"}
      onClick={onClick}
    >
      {went === "running" ? <RunningDots /> : went === "worked" ? <StepDots kind="done" /> : <ThereDots />}
      <span className="either">
        <span className="caps" aria-hidden={copied}>
          {says(way)}
        </span>
        <span className="caps" aria-hidden={!copied}>
          Copied
        </span>
      </span>
      {isT && <kbd aria-hidden="true">T</kbd>}
    </button>
  );
}
