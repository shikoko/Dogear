import type { ReactNode } from "react";

interface Props {
  problem: string;
  /** What Enter does. */
  enter: string;
  /** What to do instead of pressing Enter. */
  instead?: ReactNode;
  escape?: string;
  children?: ReactNode;
}

/** The keys at the bottom of the note box, and what's wrong. */
export function Foot({ problem, enter, instead, escape = "Close", children }: Props) {
  return (
    <footer>
      {problem && <span role="alert">{problem}</span>}
      <span>
        {instead ?? (
          <>
            <kbd>Enter</kbd> {enter}
          </>
        )}
      </span>
      <span>
        <kbd>Esc</kbd> {escape}
      </span>
      <span className="end">{children}</span>
    </footer>
  );
}
