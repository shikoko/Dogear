import type { Listed } from "./api";
import { when } from "./lib/notes";
import { Thumbnail } from "./Thumbnail";

interface Props {
  notes: Listed[];
  /** What to say before the time. */
  about?: (note: Listed) => string;
  onNote: (note: Listed) => void;
}

/** Notes to open, among other things. */
export const NoteCards = ({ notes, about, onNote }: Props) => (
  <div className="note-cards">
    {notes.map((it) => (
      <button type="button" className="card" key={it.id} onClick={() => onNote(it)}>
        <Thumbnail listed={it} />
        <span className="words">
          <strong>{it.unreadable ? "This note can't be read" : it.note.text}</strong>
          <small>{[about?.(it), when(it.note.at)].filter(Boolean).join(", ")}</small>
        </span>
      </button>
    ))}
  </div>
);
