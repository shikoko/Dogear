import { KindDots, LetGoDots } from "./dots";
import type { Kind } from "./lib/labels";
import "./styles/chips.css";

interface Props {
  words: string;
  kind?: Kind | undefined;
  /** How many notes have it. */
  count?: number;
  /** Whether it's chosen. */
  on: boolean;
  /** Pressing it only lets go of it. */
  letsGo?: boolean;
  disabled?: boolean;
  onClick: () => void;
}

/** Something to choose among others, in a word or two. */
export function Chip({ words, kind, count, on, letsGo, disabled, onClick }: Props) {
  return (
    <button
      type="button"
      className="chip"
      {...(letsGo ? { title: `Stop looking for ${words}` } : { "aria-pressed": on })}
      disabled={disabled}
      onClick={onClick}
    >
      {kind && <KindDots kind={kind} small />}
      <span>{words}</span>
      {count !== undefined && <em>{count}</em>}
      {letsGo && <LetGoDots />}
    </button>
  );
}

/** What a note has, when there's nothing to press. */
export const Label = ({ words, kind }: { words: string; kind?: Kind | undefined }) => (
  <span className="chip">
    {kind && <KindDots kind={kind} small />}
    <span>{words}</span>
  </span>
);
