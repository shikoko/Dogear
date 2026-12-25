import { type FormEvent, useEffect, useRef, useState } from "react";
import * as api from "./api";
import { Chip, Label } from "./Chip";
import { PencilDots } from "./dots";
import { capital, KINDS, kindOf, partOf, plain } from "./lib/labels";
import { PixelButton } from "./PixelButton";

interface Props {
  listed: api.Listed;
  /** The ones the project has, to choose from. */
  parts: string[];
  change: (asked: Promise<void>) => Promise<boolean>;
}

/** What the open note is about, and a way to say it yourself. */
export function Labels({ listed, parts, change }: Props) {
  const [changing, setChanging] = useState(false);
  const { note } = listed;
  const [kind, part] = [kindOf(note), partOf(note)];
  if (changing) return <Choose listed={listed} parts={parts} change={change} onEnd={() => setChanging(false)} />;
  const none = !kind && !part;
  // It's Claude's turn only for these. The others are done, so it won't look at them by itself.
  const waiting = none && (note.status === "new" || note.status === "claude");
  return (
    <div className="labels">
      {kind && <Label words={capital(kind)} kind={kind} />}
      {part && <Label words={part} />}
      {waiting && <span className="wait">Claude adds the labels when it looks at your notes.</span>}
      <button type="button" className="chip quiet" title="Change the labels" onClick={() => setChanging(true)}>
        <PencilDots />
        <span>{waiting ? "Do it yourself" : none ? "Add labels" : "Change"}</span>
      </button>
    </div>
  );
}

function Choose({ listed, parts, change, onEnd }: Props & { onEnd: () => void }) {
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const [kind, part] = [kindOf(listed.note) ?? "", partOf(listed.note)];
  const panel = useRef<HTMLFormElement>(null);
  useEffect(() => {
    // Its end can be below the edge of the window.
    void panel.current?.scrollIntoView({ block: "nearest" });
  }, []);

  async function save(kind: string, part: string) {
    setSaving(true);
    const worked = await change(api.labelNote(listed, kind, part));
    setSaving(false);
    return worked;
  }

  /** Enter in the field, or Done. */
  async function finish(event: FormEvent) {
    event.preventDefault();
    if (!saving && (!text.trim() || (await save(kind, text)))) onEnd();
  }

  return (
    <form
      className="filters choose"
      ref={panel}
      onSubmit={(event) => void finish(event)}
      onKeyDown={(event) => event.key === "Escape" && onEnd()}
    >
      <section aria-label="Kind">
        <h2>Kind</h2>
        <div className="chips">
          {KINDS.map((it) => (
            <Chip
              key={it}
              words={capital(it)}
              kind={it}
              on={it === kind}
              disabled={saving}
              onClick={() => void save(it === kind ? "" : it, part)}
            />
          ))}
        </div>
      </section>
      <section aria-label="Part">
        <h2>Part</h2>
        {parts.length > 0 && (
          <div className="chips">
            {parts.map((it) => {
              const on = plain(it) === plain(part);
              return <Chip key={it} words={it} on={on} disabled={saving} onClick={() => void save(kind, on ? "" : it)} />;
            })}
          </div>
        )}
        <div className="another">
          <input
            aria-label={parts.length > 0 ? "Another part" : "The part of the app"}
            placeholder={parts.length > 0 ? "Another part" : "The part of the app it's about"}
            value={text}
            maxLength={30}
            onChange={(event) => setText(event.target.value)}
          />
          <PixelButton submits disabled={saving}>
            Done
          </PixelButton>
        </div>
      </section>
    </form>
  );
}
