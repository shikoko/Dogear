import { type ReactNode, useState } from "react";
import type { Listed } from "./api";
import { KindDots, PencilDots, StatusDots } from "./dots";
import type { Group } from "./lib/arrange";
import { partOf } from "./lib/labels";
import { GROUPS, KEPT_DAYS, keyOf, when } from "./lib/notes";
import { Naming } from "./Naming";
import { StatusLabel } from "./StatusLabel";
import { ShortTags } from "./Tags";
import { Thumbnail } from "./Thumbnail";
import { useNameOf } from "./useNameOf";

interface Props {
  groups: Group[];
  /** The open note's key. */
  open: string;
  onOpen: (note: Listed) => void;
  /** They're from more than one project, so each says which. */
  mixed: boolean;
  /** Gives a part of the app another name in all of its notes. True if it worked. */
  onRename: (group: Group, name: string) => Promise<boolean>;
  /** Above the notes. */
  children: ReactNode;
}

export function NoteList({ groups, open, onOpen, mixed, onRename, children }: Props) {
  const nameOf = useNameOf();
  return (
    <div className="list">
      {children}
      {groups.map((group) => (
        <section key={group.key} aria-label={group.name}>
          {group.status ? (
            <h2>
              <StatusLabel status={group.status} />
            </h2>
          ) : (
            <Heading group={group} onRename={onRename} />
          )}
          {group.status === "fixed" && (
            <p className="kept">
              A note goes to the Recycle Bin {KEPT_DAYS} days after you mark it fixed. It still counts in Statistics.
            </p>
          )}
          {group.notes.map((listed) => {
            const { note } = listed;
            const made = when(note.at);
            const stands = !group.status && GROUPS.find((it) => it.status === note.status)?.name;
            const about = [stands, mixed && nameOf(listed.project), !group.part && partOf(note)].filter(Boolean).join(", ");
            return (
              <button
                type="button"
                className="card"
                key={keyOf(listed)}
                aria-current={keyOf(listed) === open}
                onClick={() => onOpen(listed)}
              >
                <Thumbnail listed={listed} />
                <span className="words">
                  <strong>{listed.unreadable ? listed.id : note.text}</strong>
                  <ShortTags note={note} />
                  <small>
                    {stands && <StatusDots status={note.status} small />}
                    <span>
                      {about}
                      {about && made && ", "}
                      <time>{made}</time>
                    </span>
                  </small>
                </span>
              </button>
            );
          })}
        </section>
      ))}
    </div>
  );
}

/** Over notes that have the same kind, or the same of something else. */
function Heading({ group, onRename }: { group: Group; onRename: Props["onRename"] }) {
  const [naming, setNaming] = useState(false);
  if (naming && group.part) {
    return (
      <Naming
        what="The part's name"
        name={group.part}
        longest={30}
        hint="With another part's name, they become one."
        onName={(name) => onRename(group, name)}
        onEnd={() => setNaming(false)}
      />
    );
  }
  return (
    <h2 className="group">
      {group.kind && <KindDots kind={group.kind} />}
      <span className="caps">{group.name}</span>
      {group.part && (
        <button type="button" className="pen" title="Rename this part" aria-label={`Rename ${group.part}`} onClick={() => setNaming(true)}>
          <PencilDots />
        </button>
      )}
      <em>{group.notes.length}</em>
    </h2>
  );
}
