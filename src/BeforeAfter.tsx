import type { ReactNode } from "react";

interface Props {
  before: string;
  after: string;
  /** Shows one of them large. */
  onPick: (which: "before" | "after") => void;
  /** Claude's picture isn't there. */
  onMissing: () => void;
}

/** What you saw, and Claude's picture of it fixed, side by side. */
export function BeforeAfter({ before, after, onPick, onMissing }: Props) {
  return (
    <div className="compare">
      <Side name="Before" onClick={() => onPick("before")}>
        <img src={before} alt="The window when you made this note" decoding="async" />
      </Side>
      <Side name="After" onClick={() => onPick("after")}>
        <img src={after} alt="Claude's picture of it fixed" decoding="async" onError={onMissing} />
      </Side>
    </div>
  );
}

function Side({ name, onClick, children }: { name: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" title="Show it large" onClick={onClick}>
      <h2>{name}</h2>
      {children}
    </button>
  );
}
