import type { ReactNode } from "react";
import type { Listed } from "./api";
import { type grouped, KEPT_DAYS, keyOf, when } from "./lib/notes";
import { StatusLabel } from "./StatusLabel";
import { Tags } from "./Tags";
import { Thumbnail } from "./Thumbnail";
import { useNameOf } from "./useNameOf";

interface Props {
  groups: ReturnType<typeof grouped>;
  /** The open note's key. */
  open: string;
  onOpen: (note: Listed) => void;
  /** They're from more than one project, so each says which. */
  mixed: boolean;
  /** Above the notes. */
  children: ReactNode;
}

export function NoteList({ groups, open, onOpen, mixed, children }: Props) {
  const nameOf = useNameOf();
  return (
    <div className="list">
      {children}
      {groups.map((group) => (
        <section key={group.status} aria-label={group.name}>
          <h2>
            <StatusLabel status={group.status} />
          </h2>
          {group.status === "fixed" && (
            <p className="kept">
              A note goes to the Recycle Bin {KEPT_DAYS} days after you mark it fixed. It still counts in Statistics.
            </p>
          )}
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
                <small>{[mixed && nameOf(listed.project), when(listed.note.at)].filter(Boolean).join(", ")}</small>
              </span>
            </button>
          ))}
        </section>
      ))}
    </div>
  );
}
