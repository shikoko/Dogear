import { PencilIcon } from "./icons";

/** Beside words of yours. `what` completes "Change …". */
export const ChangeButton = ({ what, onClick }: { what: string; onClick: () => void }) => (
  <button type="button" className="quiet" title={`Change ${what}`} aria-label={`Change ${what}`} onClick={onClick}>
    <PencilIcon />
  </button>
);
