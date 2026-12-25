import type { ReactNode } from "react";
import { CopyDots, StatusDots } from "./dots";
import "./styles/pixel-button.css";
import "./styles/state-line.css";

interface ButtonProps {
  accent?: boolean;
  /** It has the picture for copying. */
  copies?: boolean;
  /** It sends the form it's in. */
  submits?: boolean;
  disabled?: boolean;
  onClick?: () => void;
  children: ReactNode;
}

export function PixelButton({ accent = false, copies = false, submits = false, children, ...rest }: ButtonProps) {
  return (
    <button type={submits ? "submit" : "button"} className={accent ? "pixel accent" : "pixel"} {...rest}>
      {copies && <CopyDots />}
      <span className="caps">{children}</span>
    </button>
  );
}

/** How something is going: with a green tick if it's `on`, and a word about it in `note`. */
export function StateLine({ on = false, note, children }: { on?: boolean; note?: string; children: ReactNode }) {
  return (
    <p className="state" aria-live="polite">
      {on && <StatusDots status="fixed" />}
      <b>{children}</b>
      {note && <span>{note}</span>}
    </p>
  );
}
