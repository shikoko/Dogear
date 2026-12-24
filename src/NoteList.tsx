import { convertFileSrc } from "@tauri-apps/api/core";
import type { Listed } from "./api";
import { type grouped, inFolder, keyOf, when } from "./lib/notes";

interface Props {
  groups: ReturnType<typeof grouped>;
  /** The open note's key. */
  open: string;
  onOpen: (note: Listed) => void;
}

export function NoteList({ groups, open, onOpen }: Props) {
  return (
    <div className="list">
      {groups.map((group) => (
        <section key={group.status} aria-label={group.name}>
          <h2>{group.name}</h2>
          {group.notes.map((listed) => (
            <button
              type="button"
              key={keyOf(listed)}
              aria-current={keyOf(listed) === open}
              onClick={() => onOpen(listed)}
            >
              <Thumbnail listed={listed} />
              <span className="words">
                <strong>{listed.unreadable ? listed.id : listed.note.text}</strong>
                <small>{[listed.project, when(listed.note.at)].filter(Boolean).join(", ")}</small>
              </span>
            </button>
          ))}
        </section>
      ))}
    </div>
  );
}

/** The last picture of the clip if there is one: the full-size picture can be very big. */
function Thumbnail({ listed }: { listed: Listed }) {
  const file = listed.note.frames.at(-1) || listed.note.picture;
  if (!file) return <span className="no-picture" />;
  return <img src={convertFileSrc(inFolder(listed, file))} alt="" loading="lazy" decoding="async" />;
}
