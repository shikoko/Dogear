import type { ReactNode } from "react";
import "./styles/room.css";

const WIDE = 36;

interface Props {
  /** From 0 to 1. */
  full: number;
  /** Red, by default when there's hardly any room left. */
  tight?: boolean;
  children: ReactNode;
}

/** How full something is, or how far, in little lights. */
export function Room({ full, tight = full > 0.95, children }: Props) {
  // One is lit as soon as there's something.
  const lit = full > 0 ? Math.max(1, Math.round(WIDE * full)) : 0;
  const colour = tight ? "danger" : "accent";
  return (
    <div className="room">
      <svg width={WIDE * 5} height="15" viewBox={`0 0 ${WIDE * 3} 9`} aria-hidden="true">
        {Array.from({ length: WIDE * 3 }, (_, index) => {
          const across = Math.floor(index / 3);
          return (
            <rect
              key={index}
              x={across * 3 + 0.3}
              y={(index % 3) * 3 + 0.3}
              width="2.4"
              height="2.4"
              rx=".5"
              fill={`var(--${across < lit ? colour : "dot-off"})`}
            />
          );
        })}
      </svg>
      {children}
    </div>
  );
}
