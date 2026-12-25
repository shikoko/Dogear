import { useMemo, useState } from "react";
import * as api from "./api";
import { BeforeAfter } from "./BeforeAfter";
import { BranchBar } from "./BranchBar";
import { CheckQueue } from "./CheckQueue";
import { UpdateFirst, WhereFixed } from "./FixVersion";
import { BinIcon, FolderIcon } from "./icons";
import { JustDone } from "./JustDone";
import { answered, asChecked, byBranch, nextAfter, sentBack } from "./lib/checking";
import { copyText } from "./lib/clipboard";
import { forClaude, keyOf } from "./lib/notes";
import { wayThere } from "./lib/there";
import { NothingToCheck } from "./NoNotes";
import { StillWrong } from "./StillWrong";
import { Summary } from "./Summary";
import { TakeMeThere } from "./TakeMeThere";
import { Tries } from "./Tries";
import { useKeys } from "./useKeys";
import { Verdict } from "./Verdict";
import "./styles/open-note.css";
import "./styles/checking.css";

interface Props {
  /** The project's notes, or everyone's, whatever their status. */
  notes: api.Listed[];
  /** The notes you've answered in this round, by their keys, the last one last. */
  done: string[];
  onDone: (done: string[]) => void;
  change: (asked: Promise<void>) => Promise<boolean>;
  /** The versions of the apps that are running. */
  running: api.Running[];
  /** To the other notes. */
  onBack: () => void;
  /** To the ones Claude has. */
  onClaude: () => void;
}

/** Goes through what Claude fixed, one note at a time. Notes on the same branch come one after another. The ones you've
    answered stay, so that you can go back and change your answer, and all of them are shown together at the end. */
export function Checking({ notes, done, onDone, change, running, onBack, onClaude }: Props) {
  /** Empty at the end. */
  const [picked, setPicked] = useState("");
  const [wrong, setWrong] = useState(false);

  const branches = byBranch(notes.filter((it) => it.note.status === "check" || (done.includes(keyOf(it)) && answered(it))));
  const all = branches.flatMap((branch) => branch.notes);
  const left = all.some((it) => it.note.status === "check");
  const open = all.find((it) => keyOf(it) === picked) ?? all.find((it) => it.note.status === "check");
  const branch = branches.find((it) => open && it.notes.includes(open));
  const seen = useMemo(() => open && asChecked(open), [open]);
  // Stays on this one when Claude finishes another.
  if (open && keyOf(open) !== picked) show(open);

  // What Undo takes back: the answer to this note, or the last one you gave.
  const last = done.flatMap((key) => all.filter((it) => keyOf(it) === key && answered(it))).at(-1);
  const back = open && answered(open) ? open : last;

  function show(listed: api.Listed | undefined) {
    setPicked(listed ? keyOf(listed) : "");
    setWrong(false);
  }

  async function answer(listed: api.Listed, asked: Promise<void>) {
    // First, so that the note doesn't go away for a moment. Until its answer is saved, this does nothing.
    onDone([...done.filter((key) => key !== keyOf(listed)), keyOf(listed)]);
    if (await change(asked)) show(nextAfter(all, listed));
  }

  function fixed() {
    if (!open || open.note.status === "fixed") return;
    void answer(open, sentBack(open) ? api.checkAgain(open).then(() => api.closeNote(open)) : api.closeNote(open));
  }

  async function sendBack(listed: api.Listed, text: string) {
    await copyText(forClaude([listed]));
    // What you said before is taken back first, or both would be in the note.
    if (sentBack(listed)) await api.checkAgain(listed);
    await api.sendBack(listed, text);
  }

  async function undo() {
    if (back && (await change(api.checkAgain(back)))) show(back);
  }

  const at = open ? all.indexOf(open) : all.length;
  const to = (listed: api.Listed | undefined) => listed && show(listed);
  const end = left ? undefined : () => show(undefined);
  useKeys(
    wrong
      ? null
      : {
          arrowleft: () => to(all[at - 1]),
          arrowright: () => (at === all.length - 1 ? end?.() : to(all[at + 1])),
          f: fixed,
          w: () => open && setWrong(true),
          "ctrl+z": () => void undo(),
        },
  );
  const queue = <CheckQueue branches={branches} all={all} open={open} still={wrong} onOpen={show} onEnd={end} />;

  if (all.length === 0) {
    return <NothingToCheck count={notes.filter((it) => it.note.status === "claude").length} onClaude={onClaude} />;
  }
  if (!open || !branch || !seen) {
    return (
      <main className="checking">
        <Summary notes={all} change={change} onOpen={show} onBack={onBack} />
        {queue}
      </main>
    );
  }
  const said = sentBack(open) ? open.note.stillWrong?.at(-1)?.text : undefined;
  const { note } = seen;
  return (
    <main className="checking">
      <BranchBar key={`${branch.project}/${branch.name}`} branch={branch} />
      <BeforeAfter key={keyOf(open)} listed={seen} keys={!wrong} />
      {/* Only this scrolls, so that everything else stays where it is from note to note. */}
      <div className="body" key={`${keyOf(open)} words`}>
        <h1 className={note.text.length > 90 ? "long" : undefined}>{note.text}</h1>
        <UpdateFirst listed={seen} apps={running} />
        {note.problem && <p className="missing">{note.problem}</p>}
        <Tries listed={seen} />
        <section>
          <h2>What Claude changed</h2>
          <p>{note.fix || "Claude didn't say."}</p>
          <WhereFixed listed={seen} apps={running} />
        </section>
        {said && (
          <section>
            <h2>What you said is still wrong</h2>
            <p>{said}</p>
          </section>
        )}
      </div>
      <div className="answer">
        {wrong ? (
          <StillWrong
            said={said}
            onSend={(text) => answer(open, sendBack(open, text))}
            onCancel={() => setWrong(false)}
          />
        ) : (
          <div className="actions">
            <Verdict
              keys
              answer={answered(open) ? (sentBack(open) ? "wrong" : "fixed") : undefined}
              onFixed={fixed}
              onWrong={() => setWrong(true)}
            />
            {back && (
              <JustDone
                key={`${keyOf(back)} ${back === open}`}
                listed={back}
                here={back === open}
                all={all}
                change={change}
                onUndo={() => void undo()}
                onAll={end}
              />
            )}
            <span className="tail">
              <TakeMeThere key={`${keyOf(open)} there`} way={wayThere(open, running)} change={change} keys />
              <button
                type="button"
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
            </span>
          </div>
        )}
      </div>
      {queue}
    </main>
  );
}
