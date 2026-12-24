import { useState } from "react";
import * as api from "./api";
import { CopyDots, StatusDots } from "./dots";
import { BinIcon, FolderIcon } from "./icons";
import { answered } from "./lib/checking";
import { copyText } from "./lib/clipboard";
import { forClaude, placeOf, when } from "./lib/notes";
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
        <Tries listed={listed} />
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
