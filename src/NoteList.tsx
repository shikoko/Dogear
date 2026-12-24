import type { ReactNode } from "react";
import type { Listed } from "./api";
import { type grouped, keyOf, when } from "./lib/notes";
import { StatusLabel } from "./StatusLabel";
import { Tags } from "./Tags";
import { Thumbnail } from "./Thumbnail";

interface Props {
  groups: ReturnType<typeof grouped>;
  /** The open note's key. */
  open: string;
  onOpen: (note: Listed) => void;
  /** Above the notes. */
  children: ReactNode;
}

export function NoteList({ groups, open, onOpen, children }: Props) {
  return (
    <div className="list">
      {children}
      {groups.map((group) => (
        <section key={group.status} aria-label={group.name}>
          <h2>
            <StatusLabel status={group.status} />
          </h2>
          {group.notes.map((listed) => (
            <button
              type="button"
              className="card"
              key={keyOf(listed)}
              aria-current={keyOf(listed) === open}
              onClick={() => onOpen(listed)}
            >
              <Thumbnail listed={listed} />
              <span className="words">
                <strong>{listed.unreadable ? listed.id : listed.note.text}</strong>
                <Tags image={!!listed.note.picture} video={!!listed.note.clip} />
                <small>{[listed.project, when(listed.note.at)].filter(Boolean).join(", ")}</small>
              </span>
            </button>
          ))}
        </section>
      ))}
    </div>
  );
}
