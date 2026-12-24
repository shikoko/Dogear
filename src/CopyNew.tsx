import type { Listed } from "./api";
import { CopyDots } from "./dots";
import { newByProject } from "./lib/notes";
import { useNameOf } from "./useNameOf";
import "./styles/pixel-button.css";
import "./styles/copy-new.css";

/** What was just copied for Claude. */
export interface Copied {
  count: number;
  project: string;
}

interface Props {
  /** The notes that are showing. */
  notes: Listed[];
  copied: Copied | null;
  onCopy: (notes: Listed[]) => void;
}

/** Copies every new note at once, for one Claude. Each project has its own button, as a Claude works on one project. */
export function CopyNew({ notes, copied, onCopy }: Props) {
  const nameOf = useNameOf();
  const projects = newByProject(notes);
  if (projects.length === 0 && !copied) return null;
  return (
    <div className="copy-new">
      {copied && (
        <p role="status">
          Copied {copied.count} {copied.count === 1 ? "note" : "notes"} from {nameOf(copied.project)}. Paste{" "}
          {copied.count === 1 ? "it" : "them"} to Claude{projects.length > 0 && " before you copy more"}.
        </p>
      )}
      {projects.map(([project, together]) => (
        <button
          type="button"
          className="pixel accent"
          key={project}
          title={`Copy the new notes from ${nameOf(project)}, to paste to Claude`}
          // After the first click of a double click, the next project's button can be here.
          onClick={(event) => event.detail < 2 && onCopy(together)}
        >
          <CopyDots />
          <span className="caps">
            {projects.length > 1 ? `Copy ${together.length} new from ${nameOf(project)}` : `Copy ${together.length} new for Claude`}
          </span>
        </button>
      ))}
    </div>
  );
}
