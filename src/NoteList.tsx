import { convertFileSrc } from "@tauri-apps/api/core";
import type { Listed } from "./api";
import { Corners } from "./dots";
import { type grouped, inFolder, keyOf, when } from "./lib/notes";
import { StatusLabel } from "./StatusLabel";
import { Tags } from "./Tags";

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
          <h2>
            <StatusLabel status={group.status} />
          </h2>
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
                <Tags image={!!listed.note.picture} video={!!listed.note.clip} />
                <small>{[listed.project, when(listed.note.at)].filter(Boolean).join(", ")}</small>
              </span>
              {keyOf(listed) === open && <Corners />}
            </button>
          ))}
        </section>
      ))}
    </div>
  );
}

/** The full-size picture comes last: it can be very big. */
function Thumbnail({ listed }: { listed: Listed }) {
  const file = listed.note.thumbnail || listed.note.frames.at(-1) || listed.note.picture;
  return (
    <span className="thumbnail">
      {file && <img src={convertFileSrc(inFolder(listed, file))} alt="" loading="lazy" decoding="async" />}
    </span>
  );
}
