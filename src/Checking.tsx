import { useEffect, useState } from "react";
import * as api from "./api";
import { BranchBar } from "./BranchBar";
import { CheckPictures } from "./CheckPictures";
import { CheckQueue } from "./CheckQueue";
import { BinIcon, CheckIcon, FolderIcon } from "./icons";
import { byBranch, nextAfter } from "./lib/checking";
import { copyText } from "./lib/clipboard";
import { forClaude, keyOf } from "./lib/notes";
import { StillWrong } from "./StillWrong";
import { Tries } from "./Tries";
import "./styles/open-note.css";
import "./styles/checking.css";

/** How long you can undo. Dogear keeps a fixed note's clip a little longer than this (KEEP_CLIP in notes.rs). */
const UNDO_FOR = 45_000;

interface Props {
  /** The project's notes, or everyone's, whatever their status. */
  notes: api.Listed[];
  change: (asked: Promise<void>) => Promise<boolean>;
}

/** Goes through what Claude fixed, one note at a time. Notes on the same branch come one after another. */
export function Checking({ notes, change }: Props) {
  const [picked, setPicked] = useState("");
  /** The notes you've dealt with since you came here. */
  const [done, setDone] = useState<string[]>([]);
  const [last, setLast] = useState<api.Listed | null>(null);
  const [wrong, setWrong] = useState(false);

  useEffect(() => {
    if (!last) return;
    const timer = setTimeout(() => setLast(null), UNDO_FOR);
    return () => clearTimeout(timer);
  }, [last]);

  const branches = byBranch(notes.filter((it) => it.note.status === "check" || done.includes(keyOf(it))));
  const all = branches.flatMap((branch) => branch.notes);
  const waiting = all.filter((it) => it.note.status === "check");
  const open = waiting.find((it) => keyOf(it) === picked) ?? waiting[0];
  const branch = branches.find((it) => open && it.notes.includes(open));
  // Stays on this one when Claude finishes another.
  if (open && keyOf(open) !== picked) show(open);

  function show(listed: api.Listed | undefined) {
    setPicked(listed ? keyOf(listed) : "");
    setWrong(false);
  }

  async function finish(listed: api.Listed, asked: Promise<void>) {
    if (!(await change(asked))) return;
    setDone((before) => [...before.filter((key) => key !== keyOf(listed)), keyOf(listed)]);
    setLast(listed);
    show(nextAfter(waiting, listed));
  }

  async function undo(listed: api.Listed) {
    setLast(null);
    if (await change(api.checkAgain(listed))) show(listed);
  }

  return (
    <main className="checking">
      {open && branch && (
        <>
          <BranchBar key={`${branch.project}/${branch.name}`} branch={branch} at={branch.notes.indexOf(open) + 1} />
          <CheckPictures key={keyOf(open)} listed={open} />
          <div className="body">
            <h1 className={open.note.text.length > 90 ? "long" : undefined}>{open.note.text}</h1>
            {open.note.problem && <p className="missing">{open.note.problem}</p>}
            <Tries listed={open} />
            <section>
              <h2>What Claude changed</h2>
              <p>{open.note.fix || "Claude didn't say."}</p>
            </section>
            {wrong ? (
              <StillWrong
                onSend={(text) => finish(open, copyText(forClaude([open])).then(() => api.sendBack(open, text)))}
                onCancel={() => setWrong(false)}
              />
            ) : (
              <div className="actions">
                <button
                  type="button"
                  className="main"
                  // The second click of a double click would be on the next note.
                  onClick={(event) => event.detail < 2 && void finish(open, api.closeNote(open))}
                >
                  <CheckIcon /> Fixed
                </button>
                <button type="button" onClick={() => setWrong(true)}>
                  Still wrong
                </button>
                <button
                  type="button"
                  className="end"
                  title="Open its folder"
                  aria-label="Open its folder"
                  onClick={() => void change(api.openNoteFolder(open))}
                >
                  <FolderIcon />
                </button>
                <button
                  type="button"
                  title="Move to the Recycle Bin"
                  aria-label="Move to the Recycle Bin"
                  onClick={() => void change(api.deleteNote(open))}
                >
                  <BinIcon />
                </button>
              </div>
            )}
          </div>
        </>
      )}
      {!open && (
        <div className="nothing">
          <h2>{all.length > 0 ? "That was the last one" : "Nothing to check"}</h2>
        </div>
      )}
      {all.length > 1 && <CheckQueue branches={branches} open={open} onOpen={show} />}
      {last && <Done listed={last} all={all} change={change} onUndo={() => void undo(last)} />}
    </main>
  );
}

interface DoneProps {
  listed: api.Listed;
  all: api.Listed[];
  change: Props["change"];
  onUndo: () => void;
}

/** What you just did, and a way back. */
function Done({ listed, all, change, onUndo }: DoneProps) {
  const [copied, setCopied] = useState(0);
  // As the note is now. It was still there to check when you pressed the button.
  const sentBack = all.find((it) => keyOf(it) === keyOf(listed))?.note.status === "claude";
  // Each one you send back replaces the one before it on the clipboard.
  const together = all.filter((it) => it.note.status === "claude" && it.project === listed.project);
  return (
    <div className="done" role="status">
      <span>
        {copied > 0 && `Copied ${copied} notes. Paste them to Claude.`}
        {!copied && (sentBack ? "Copied for Claude: " : "Fixed: ")}
        {!copied && <b>{listed.note.text}</b>}
      </span>
      {sentBack && together.length > 1 && !copied && (
        <button
          type="button"
          onClick={() => void change(copyText(forClaude(together))).then((it) => setCopied(it ? together.length : 0))}
        >
          Copy all {together.length}
        </button>
      )}
      <button type="button" onClick={onUndo}>
        Undo
      </button>
    </div>
  );
}
