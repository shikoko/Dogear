import { convertFileSrc } from "@tauri-apps/api/core";
import { useState } from "react";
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
  /** Copies these notes together. True if it worked. */
  onCopy: (notes: Listed[]) => Promise<boolean>;
}

export function NoteList({ groups, open, onOpen, onCopy }: Props) {
  const [copied, setCopied] = useState(0);
  return (
    <div className="list">
      {copied > 0 && <p role="status">Copied {copied} notes. Paste them to Claude.</p>}
      {groups.map((group) => (
        <section key={group.status} aria-label={group.name}>
          <div className="heading">
            <h2>
              <StatusLabel status={group.status} />
            </h2>
            {group.status === "new" && canGoTogether(group.notes) && (
              <button
                type="button"
                className="quiet"
                onClick={() => void onCopy(group.notes).then((done) => setCopied(done ? group.notes.length : 0))}
              >
                Copy all {group.notes.length}
              </button>
            )}
          </div>
          {group.notes.map((listed) => (
            <button
              type="button"
              className="card"
              key={keyOf(listed)}
              aria-current={keyOf(listed) === open}
              onClick={() => {
                setCopied(0);
                onOpen(listed);
              }}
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

/** Several notes for one Claude, which works on one project. */
const canGoTogether = (notes: Listed[]) =>
  notes.length > 1 && notes.every((it) => it.project === notes[0]?.project && !it.unreadable);

/** The full-size picture comes last: it can be very big. */
function Thumbnail({ listed }: { listed: Listed }) {
  const file = listed.note.thumbnail || listed.note.frames.at(-1) || listed.note.picture;
  return (
    <span className="thumbnail">
      {file && <img src={convertFileSrc(inFolder(listed, file))} alt="" loading="lazy" decoding="async" />}
    </span>
  );
}
