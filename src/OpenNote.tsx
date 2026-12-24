import { useState } from "react";
import * as api from "./api";
import { Details } from "./Details";
import { CopyDots, StatusDots } from "./dots";
import { UpdateFirst, WhereFixed } from "./FixVersion";
import { BinIcon, FolderIcon } from "./icons";
import { answered } from "./lib/checking";
import { copyText } from "./lib/clipboard";
import { forClaude } from "./lib/notes";
import { Pictures } from "./Pictures";
import { StatusLabel } from "./StatusLabel";
import { StillWrong } from "./StillWrong";
import { Tags } from "./Tags";
import { Tries } from "./Tries";
import { Verdict } from "./Verdict";
import "./styles/open-note.css";
import "./styles/pixel-button.css";

interface Props {
  listed: api.Listed;
  change: (asked: Promise<void>) => Promise<boolean>;
  /** The versions of the apps that are running. */
  running: api.Running[];
}

/** The note that's open: what you saw, what you said, and what to do next. */
export function OpenNote({ listed, change, running }: Props) {
  const { note, unreadable } = listed;
  const [wrong, setWrong] = useState(false);
  const [copied, setCopied] = useState(false);
  // Once it's closed, it doesn't matter what you run.
  const toCheck = note.status === "check" ? running : [];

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
        </div>
        <h1 className={note.text.length > 90 ? "long" : undefined}>{unreadable ? "This note can't be read" : note.text}</h1>
        {unreadable && <p role="alert">{unreadable}</p>}
        <UpdateFirst listed={listed} apps={toCheck} />
        {note.problem && <p className="missing">{note.problem}</p>}
        <Tries listed={listed} />
        {note.fix && (
          <section>
            <h2>What Claude changed</h2>
            <p>{note.fix}</p>
            <WhereFixed listed={listed} apps={toCheck} branch={note.fixBranch} />
          </section>
        )}
        <Details listed={listed} />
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
              <Verdict onFixed={() => void change(api.closeNote(listed))} onWrong={() => setWrong(true)} />
            )}
            {!unreadable && (note.status === "new" || note.status === "claude") && (
              <button
                type="button"
                className={note.status === "new" ? "pixel accent" : "pixel"}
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
