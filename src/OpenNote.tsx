import { convertFileSrc } from "@tauri-apps/api/core";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import * as api from "./api";
import { BinIcon, CheckIcon, CopyIcon, FolderIcon } from "./icons";
import { copyText } from "./lib/clipboard";
import { forClaude, inFolder, placeOf, when } from "./lib/notes";
import { Pictures } from "./Pictures";
import { StatusLabel } from "./StatusLabel";
import { Tags } from "./Tags";
import "./styles/open-note.css";

interface Props {
  listed: api.Listed;
  change: (asked: Promise<void>) => Promise<boolean>;
}

/** The note that's open: what you saw, what you said, and what to do next. */
export function OpenNote({ listed, change }: Props) {
  const { note, unreadable } = listed;
  const [wrong, setWrong] = useState(false);
  const [copied, setCopied] = useState(false);
  const where = [listed.project, when(note.at), note.window === listed.project ? "" : note.window, placeOf(note)];

  /** Copies first: a note that says it's with Claude must have been given to it. */
  async function copy(then: () => Promise<void>) {
    const done = await change(copyText(forClaude([listed])).then(then));
    setCopied(done);
    return done;
  }

  return (
    <main className="open">
      <Pictures listed={listed} />
      <div className="body">
        <div className="where">
          <StatusLabel status={note.status} />
          <Tags image={!!note.picture} video={!!note.clip} seconds={note.clipSeconds} />
          <small>{where.filter(Boolean).join(", ")}</small>
        </div>
        <h1 className={note.text.length > 90 ? "long" : undefined}>{unreadable ? "This note can't be read" : note.text}</h1>
        {unreadable && <p role="alert">{unreadable}</p>}
        {note.problem && <p className="missing">{note.problem}</p>}
        {note.stillWrong?.map((again, index) => (
          <section key={index}>
            {again.fix && (
              <>
                <h2>A fix that didn&apos;t do it</h2>
                <p>{again.fix}</p>
                {again.fixPicture && (
                  <img src={convertFileSrc(inFolder(listed, again.fixPicture))} alt="That fix" loading="lazy" />
                )}
              </>
            )}
            <h2>What you said was still wrong</h2>
            <p>{again.text}</p>
          </section>
        ))}
        {note.fix && (
          <section>
            <h2>What Claude changed</h2>
            <p>{note.fix}</p>
            {note.fixBranch && (
              <small>
                On the branch <b>{note.fixBranch}</b>
              </small>
            )}
          </section>
        )}
        {wrong && note.status === "check" ? (
          <StillWrong
            onSend={async (text) => {
              if (await copy(() => api.sendBack(listed, text))) setWrong(false);
            }}
            onCancel={() => setWrong(false)}
          />
        ) : (
          <div className="actions">
            {note.status === "check" && (
              <>
                <button type="button" className="main" onClick={() => void change(api.closeNote(listed))}>
                  <CheckIcon /> Fixed
                </button>
                <button type="button" onClick={() => setWrong(true)}>
                  Still wrong
                </button>
              </>
            )}
            {!unreadable && (note.status === "new" || note.status === "claude") && (
              <button
                type="button"
                className={note.status === "new" ? "main" : undefined}
                onClick={() => void copy(() => api.givenToClaude(listed))}
              >
                <CopyIcon /> {note.status === "new" ? "Copy for Claude" : "Copy again"}
              </button>
            )}
            {copied && note.status === "claude" && <span role="status">Copied. Paste it to Claude.</span>}
            <button
              type="button"
              className="end"
              title="Open its folder"
              aria-label="Open its folder"
              onClick={() => void change(api.openNoteFolder(listed))}
            >
              <FolderIcon />
            </button>
            <button
              type="button"
              title="Move to the Recycle Bin"
              aria-label="Move to the Recycle Bin"
              onClick={() => void change(api.deleteNote(listed))}
            >
              <BinIcon />
            </button>
          </div>
        )}
      </div>
    </main>
  );
}

function StillWrong({ onSend, onCancel }: { onSend: (text: string) => Promise<void>; onCancel: () => void }) {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const form = useRef<HTMLDivElement>(null);
  // Its buttons can be below the edge of the window.
  useEffect(() => {
    // Newer browsers return a promise from this, which an effect must not return.
    void form.current?.scrollIntoView({ block: "nearest" });
  }, []);

  async function send() {
    if (sending || !text.trim()) return;
    setSending(true);
    await onSend(text);
    setSending(false);
  }

  function onKey(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Escape") onCancel();
    if (event.key !== "Enter" || event.shiftKey) return;
    event.preventDefault();
    void send();
  }

  return (
    <div className="still-wrong" ref={form}>
      <textarea
        autoFocus
        aria-label="What's still wrong?"
        placeholder="What's still wrong?"
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={onKey}
      />
      <div className="actions">
        <button type="button" className="main" disabled={sending || !text.trim()} onClick={() => void send()}>
          <CopyIcon /> Copy for Claude again
        </button>
        <button type="button" className="quiet" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}
