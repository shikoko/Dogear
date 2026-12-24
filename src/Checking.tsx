import { useEffect, useState } from "react";
import * as api from "./api";
import { BeforeAfter } from "./BeforeAfter";
import { BranchBar } from "./BranchBar";
import { CheckQueue } from "./CheckQueue";
import { BinIcon, FolderIcon } from "./icons";
import { JustDone } from "./JustDone";
import { byBranch, nextAfter } from "./lib/checking";
import { copyText } from "./lib/clipboard";
import { forClaude, keyOf } from "./lib/notes";
import { StillWrong } from "./StillWrong";
import { Tries } from "./Tries";
import { useKeys } from "./useKeys";
import { Verdict } from "./Verdict";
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

  const at = open ? waiting.indexOf(open) : -1;
  const to = (listed: api.Listed | undefined) => listed && show(listed);
  const fixed = () => open && void finish(open, api.closeNote(open));
  useKeys(
    wrong
      ? null
      : {
          arrowleft: () => to(waiting[at - 1]),
          arrowright: () => to(waiting[at + 1]),
          f: fixed,
          w: () => open && setWrong(true),
          "ctrl+z": () => last && void undo(last),
        },
  );
  const justDone = last && (
    <JustDone key={keyOf(last)} listed={last} all={all} change={change} onUndo={() => void undo(last)} />
  );

  if (!open || !branch) {
    return (
      <main className="checking">
        <div className="nothing">
          <h2>{all.length > 0 ? "That was the last one" : "Nothing to check"}</h2>
          {justDone}
        </div>
      </main>
    );
  }
  return (
    <main className="checking">
      <BranchBar key={`${branch.project}/${branch.name}`} branch={branch} />
      <BeforeAfter key={keyOf(open)} listed={open} keys={!wrong} />
      {/* Only this scrolls, so that everything else stays where it is from note to note. */}
      <div className="body" key={`${keyOf(open)} words`}>
        <h1 className={open.note.text.length > 90 ? "long" : undefined}>{open.note.text}</h1>
        {open.note.problem && <p className="missing">{open.note.problem}</p>}
        <Tries listed={open} />
        <section>
          <h2>What Claude changed</h2>
          <p>{open.note.fix || "Claude didn't say."}</p>
        </section>
      </div>
      <div className="answer">
        {wrong ? (
          <StillWrong
            onSend={(text) => finish(open, copyText(forClaude([open])).then(() => api.sendBack(open, text)))}
            onCancel={() => setWrong(false)}
          />
        ) : (
          <div className="actions">
            <Verdict keys onFixed={fixed} onWrong={() => setWrong(true)} />
            {justDone}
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
      <CheckQueue branches={branches} waiting={waiting} open={open} still={wrong} onOpen={show} />
    </main>
  );
}
