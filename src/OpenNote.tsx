import { useState } from "react";
import type { Writing } from "./Additions";
import * as api from "./api";
import { ChangeButton } from "./ChangeButton";
import { Details } from "./Details";
import { CopyDots, StatusDots } from "./dots";
import { UpdateFirst, WhereFixed } from "./FixVersion";
import { BinIcon, FolderIcon, PlusIcon } from "./icons";
import { Labels } from "./Labels";
import { answered } from "./lib/checking";
import { copyText } from "./lib/clipboard";
import { forClaude } from "./lib/notes";
import { wayThere } from "./lib/there";
import { Pictures } from "./Pictures";
import { StatusLabel } from "./StatusLabel";
import { StillWrong } from "./StillWrong";
import { Tags } from "./Tags";
import { TakeMeThere } from "./TakeMeThere";
import { Tries } from "./Tries";
import { Verdict } from "./Verdict";
import { WordsBox } from "./WordsBox";
import "./styles/open-note.css";
import "./styles/pixel-button.css";

interface Props {
  listed: api.Listed;
  /** The parts of the app that its project's notes are about. */
  parts: string[];
  change: (asked: Promise<void>) => Promise<boolean>;
  /** The versions of the apps that are running. */
  running: api.Running[];
}

/** The note that's open: what you saw, what you said, and what to do next. */
export function OpenNote({ listed, parts, change, running }: Props) {
  const { note, unreadable } = listed;
  const [wrong, setWrong] = useState(false);
  const [copied, setCopied] = useState(false);
  const [writing, setWriting] = useState<Writing | null>(null);
  // Once it's closed, it doesn't matter what you run.
  const toCheck = note.status === "check" ? running : [];

  /** Copies first: a note that says it's with Claude must have been given to it. */
  async function copy(then: () => Promise<void>) {
    const done = await change(copyText(forClaude([listed])).then(then));
    setCopied(done);
    return done;
  }

  async function save(text: string) {
    if (writing === null) return;
    const before = writing === "words" ? note.text : writing === "more" ? "" : note.added?.[writing]?.text;
    if (text.trim() !== before) {
      const saved = writing === "words" ? api.editNote(listed, text) : writing === "more" ? api.addToNote(listed, text) : api.editAdded(listed, writing, text);
      if (!(await change(saved))) return;
      setCopied(false);
    }
    setWriting(null);
  }
  // Fixed and Still wrong are the answers to a fix, and a closed note stays as it is.
  const open = !unreadable && (note.status === "new" || note.status === "claude");
  const edit = open || writing !== null ? { writing, onWrite: setWriting, onSave: save } : undefined;
  const long = note.text.length > 90;

  return (
    <main className="open">
      <Pictures listed={listed} />
      <div className="body">
        <div className="where">
          <StatusLabel status={note.status} />
          <Tags image={!!note.picture} video={!!note.clip} seconds={note.clipSeconds} />
        </div>
        {writing === "words" ? (
          <WordsBox said={note.text} asks="What's wrong?" size={long ? "long" : "title"} onSend={save} onCancel={() => setWriting(null)}>
            <span className="caps">Save</span>
          </WordsBox>
        ) : (
          <div className="said">
            <h1 className={long ? "long" : undefined}>{unreadable ? "This note can't be read" : note.text}</h1>
            {edit && <ChangeButton what="what you said" onClick={() => setWriting("words")} />}
          </div>
        )}
        {unreadable ? <p role="alert">{unreadable}</p> : <Labels listed={listed} parts={parts} change={change} />}
        <UpdateFirst listed={listed} apps={toCheck} />
        {note.problem && <p className="missing">{note.problem}</p>}
        <Tries listed={listed} edit={edit} />
        {writing === "more" && (
          <WordsBox asks="What else?" onSend={save} onCancel={() => setWriting(null)}>
            <span className="caps">Add</span>
          </WordsBox>
        )}
        {open && writing === null && (
          <button type="button" className="quiet add-more" onClick={() => setWriting("more")}>
            <PlusIcon /> <span className="caps">Add to this note</span>
          </button>
        )}
        {note.fix && (
          <section>
            <h2>What Claude changed</h2>
            <p>{note.fix}</p>
            <WhereFixed listed={listed} apps={toCheck} branch={note.fixBranch} />
          </section>
        )}
        <Details listed={listed} />
        {writing !== null ? null : wrong && note.status === "check" ? (
          <StillWrong
            onSend={async (text) => {
              if (await copy(() => api.sendBack(listed, text))) setWrong(false);
            }}
            onCancel={() => setWrong(false)}
          />
        ) : (
          <div className="actions">
            {note.status === "check" && (
              <Verdict onFixed={() => void change(api.closeNote(listed))} onWrong={() => setWrong(true)} />
            )}
            {open && (
              <button
                type="button"
                className={note.status === "new" || note.unread ? "pixel accent" : "pixel"}
                onClick={() => void copy(() => api.givenToClaude(listed))}
              >
                <CopyDots /> <span className="caps">{note.status === "new" ? "Copy for Claude" : "Copy again"}</span>
              </button>
            )}
            {answered(listed) && (
              <button
                type="button"
                className="pixel"
                title="Put it back in Check this"
                onClick={() => void change(api.checkAgain(listed))}
              >
                <StatusDots status="check" /> <span className="caps">Check again</span>
              </button>
            )}
            {note.status === "claude" && (copied || note.unread) && (
              <span role="status">{copied ? "Copied. Paste it to Claude." : "Claude hasn't read your change yet."}</span>
            )}
            <span className="tail">
              <TakeMeThere way={wayThere(listed, running)} change={change} />
              <button
                type="button"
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
            </span>
          </div>
        )}
      </div>
    </main>
  );
}
