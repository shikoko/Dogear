import type { CSSProperties } from "react";
import { PLAN_LIGHTS, STEP_LIGHTS } from "./dots";
import "./styles/wall.css";

/** How many lights wide and tall each light of the small picture is here. */
const TIMES = 4;

const PICTURES = { plan: PLAN_LIGHTS, tick: STEP_LIGHTS.done, dash: STEP_LIGHTS.skipped };

interface Props {
  shows: keyof typeof PICTURES;
  /** The picture draws itself, and its light runs over the wall. */
  draws?: boolean;
}

/** A wall of little lights, with one of Dogear's pictures lit on it. */
export function Wall({ shows, draws = false }: Props) {
  const rows = PICTURES[shows];
  const lit = rows.flatMap((row, y) => [...row].flatMap((light, x) => (light === "#" ? [{ x, y }] : [])));
  const side = rows.length * TIMES;
  return (
    <div className={`wall shows-${shows}${draws ? " draws" : ""}`} aria-hidden="true">
      <svg viewBox={`0 0 ${side * 3} ${side * 3}`}>
        {lit.flatMap(({ x, y }) =>
          Array.from({ length: TIMES * TIMES }, (_, at) => {
            const [left, top] = [x * TIMES + (at % TIMES), y * TIMES + Math.floor(at / TIMES)];
            // A tick is drawn from the left to the right.
            return <rect key={`${left},${top}`} style={{ "--at": left } as CSSProperties} x={left * 3 + 0.3} y={top * 3 + 0.3} width="2.4" height="2.4" rx="0.5" />;
          }),
        )}
      </svg>
    </div>
  );
}
