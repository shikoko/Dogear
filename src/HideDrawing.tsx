import { PencilDots } from "./dots";
import "./styles/hide-drawing.css";

/** Shows the picture without what you drew on it, and with it again. */
export function HideDrawing({ hidden, onHide }: { hidden: boolean; onHide: (hidden: boolean) => void }) {
  const name = hidden ? "Show drawing" : "Hide drawing";
  return (
    <button type="button" className="drawing" title={name} aria-label={name} onClick={() => onHide(!hidden)}>
      <PencilDots /> <span>{name}</span>
    </button>
  );
}
