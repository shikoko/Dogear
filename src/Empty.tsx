import type { ReactNode } from "react";
import { Dog, type Mood } from "./Dog";
import "./styles/open-note.css";
import "./styles/pixel-button.css";
import "./styles/empty.css";

interface Props {
  mood: Mood;
  title: string;
  /** A sentence or two: why it's empty, or what to do. */
  children?: ReactNode;
  /** A button to where there is something. */
  action?: ReactNode;
}

/** A page with nothing on it yet. */
export function Empty({ mood, title, children, action }: Props) {
  return (
    <main className="empty">
      <Dog mood={mood} />
      <h1>{title}</h1>
      {children && <p>{children}</p>}
      {action && <div className="actions">{action}</div>}
    </main>
  );
}
