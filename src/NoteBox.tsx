import { type FormEvent, type KeyboardEvent, type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import * as api from "./api";
import { Canvas, type Shape, SmallPicture, Tools } from "./DrawOn";
import type { Mark, Size } from "./lib/marks";
import { suggestedProject } from "./lib/names";
import { draftAt, keyOf as planKey, stepsOf } from "./lib/plans";
import { resizeHidden } from "./lib/resize";
import { backToStep } from "./planApi";
import { StepBox } from "./StepBox";
import { Tags } from "./Tags";
import "./styles/note.css";

/** How much room the picture has in the small box, with and without the video's pictures under it. */
const small = (strip: boolean): Size => [204, strip ? 138 : 171];

/** Escape pressed again this soon after the box is small was meant for the large one. In milliseconds. */
const TWICE = 500;

/** The small window you type a note in. It's one window, hidden between notes. */
export function NoteBox() {
  const [note, setNote] = useState<api.NoteView | null>(null);
  /** The number of the note whose picture is large, to draw on. */
  const [large, setLarge] = useState<number | null>(null);
  /** Hidden while the window changes size, or the old layout would show in the new window for a moment. */
  const [resizing, setResizing] = useState(false);
  const smallSince = useRef(-TWICE);
  /** Answers to a plan's questions that were typed and not saved, by the steps' keys. The box may close meanwhile. */
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const drawing = note !== null && note.number === large;

  const load = useCallback(() => api.noteBox().then(setNote), []);

  useEffect(() => {
    void load();
    const listening = api.onNoteBox(() => void load());
    return () => void listening.then((stop) => stop());
  }, [load]);

  /** Makes the box large for this note, or small again. */
  const resize = useCallback(async (number: number | null) => {
    setResizing(true);
    try {
      await resizeHidden(
        () => api.drawOnNote(number !== null),
        () => setLarge(number),
      );
    } finally {
      if (number === null) smallSince.current = performance.now();
      setResizing(false);
    }
  }, []);

  const close = useCallback(() => {
    setNote(null);
    void api.discardNote();
  }, []);

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape" || event.isComposing) return;
      // Held down, or pressed twice by accident, it mustn't throw the note away.
      if (event.repeat || resizing || performance.now() - smallSince.current < TWICE) return;
      if (drawing) {
        void resize(null);
        return;
      }
      if (note?.back && !note.plan) {
        void backToStep();
        return;
      }
      close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawing, resizing, resize, note, close]);

  if (!note) return null;
  return (
    <main className={`note${drawing ? " large" : ""}${resizing ? " resizing" : ""}`} key={note.number}>
      <div className="fold" aria-hidden="true" />
      {note.plan && (
        <StepBox
          key={`${planKey(note.plan)}/${note.plan.on}`}
          plan={note.plan}
          checks={note.checks}
          otherVersion={note.otherVersion}
          running={note.running}
          draft={draftAt(drafts, stepsOf(note.plan).find((it) => it.key === note.plan?.on))}
          onDraft={(text) => setDrafts({ ...drafts, [note.plan?.on ?? ""]: text })}
          onChanged={load}
          onClose={close}
        />
      )}
      {!note.plan && note.project === null && <AddFirst note={note} onAdded={setNote} />}
      {!note.plan && note.project !== null && (
        <Write
          note={note}
          project={note.project}
          drawing={drawing}
          onDraw={() => !resizing && void resize(note.number)}
          onSaved={() => setNote((now) => (now?.number === note.number ? null : now))}
        />
      )}
    </main>
  );
}

interface Writing {
  note: api.NoteView;
  project: string;
  /** The picture is large, to draw on. */
  drawing: boolean;
  onDraw: () => void;
  onSaved: () => void;
}

function Write({ note, project, drawing, onDraw, onSaved }: Writing) {
  const [text, setText] = useState("");
  const [problem, setProblem] = useState("");
  const [saving, setSaving] = useState(false);
  const [shape, setShape] = useState<Shape>("circle");
  /** What's drawn, each with how much was typed by then. */
  const [drawn, setDrawn] = useState<{ mark: Mark; typed: number }[]>([]);
  const marks = drawn.map((it) => it.mark);
  const strip = note.video && note.strip.length > 0;
  const size = note.pictureSize;
  // While recording is paused there's neither an image nor a video.
  const something = note.picture !== "" || note.strip.length > 0;

  async function save() {
    if (saving) return;
    setSaving(true);
    try {
      await api.saveNote(text, marks);
      onSaved();
    } catch (reason) {
      setProblem(String(reason));
      setSaving(false);
    }
  }

  const undo = () => setDrawn((before) => before.slice(0, -1));

  function onKey(event: KeyboardEvent) {
    const last = drawn.at(-1);
    // Takes back what you did last. If that was typing, the box does it by itself.
    if (event.key.toLowerCase() === "z" && event.ctrlKey && !event.shiftKey && !event.altKey && last && text.length <= last.typed) {
      event.preventDefault();
      undo();
      return;
    }
    // While composing (Japanese, say), Enter picks a word.
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    void save();
  }

  return (
    <>
      <div className="middle">
        {something && !(drawing && size) && (
          <div className="window">
            {note.picture && size && (
              <SmallPicture picture={note.picture} size={size} marks={marks} box={small(strip)} onOpen={onDraw} />
            )}
            <Tags image={note.picture !== ""} video={strip} seconds={note.seconds} />
          </div>
        )}
        {drawing && size && (
          <Canvas
            picture={note.picture}
            size={size}
            marks={marks}
            shape={shape}
            onDrawn={(mark) => setDrawn((before) => [...before, { mark, typed: text.length }])}
          />
        )}
        <label>
          <strong title={note.window}>{note.step || project}</strong>
          <textarea
            autoFocus
            aria-label="What's wrong?"
            placeholder="What's wrong?"
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={onKey}
          />
        </label>
        {drawing && <Tools shape={shape} onShape={setShape} />}
      </div>
      {strip && !drawing && (
        <div className="strip" aria-hidden="true">
          {note.strip.map((picture, index) => (
            <img key={index} src={picture} alt="" />
          ))}
        </div>
      )}
      <Foot problem={problem || note.problem} enter="Save" escape={drawing ? "Back to the small box" : note.back ? "Back" : "Close"}>
        {drawing && (
          <button
            type="button"
            className="switch"
            disabled={marks.length === 0}
            onMouseDown={(event) => event.preventDefault()}
            onClick={undo}
          >
            <kbd>Ctrl+Z</kbd> Undo
          </button>
        )}
        {something && <Switch note={note} />}
      </Foot>
    </>
  );
}

/** What pressing the shortcut again does, or the other shortcut. A click does the same. */
function Switch({ note }: { note: api.NoteView }) {
  return (
    <button
      type="button"
      className="switch"
      // Keeps the caret where you're typing.
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => void api.switchNote()}
    >
      <kbd>{note.shortcut}</kbd> {note.again && "again "}
      {note.video ? "for only an image" : "to add a video"}
    </button>
  );
}

function AddFirst({ note, onAdded }: { note: api.NoteView; onAdded: (note: api.NoteView | null) => void }) {
  const [project, setProject] = useState(() => suggestedProject(note.exe, note.projects));
  const [problem, setProblem] = useState("");
  const [adding, setAdding] = useState(false);

  async function add(event: FormEvent) {
    event.preventDefault();
    if (adding || !project.trim()) return;
    setAdding(true);
    try {
      onAdded(await api.addAndNote(project));
    } catch (reason) {
      setProblem(String(reason));
      setAdding(false);
    }
  }

  return (
    <form onSubmit={(event) => void add(event)}>
      <strong>Record {note.exe}?</strong>
      <p>It isn&apos;t on your list, so nothing has been recorded. Name a project for its notes to add it.</p>
      <input
        autoFocus
        aria-label="Project"
        value={project}
        onChange={(event) => setProject(event.target.value)}
        onFocus={(event) => event.target.select()}
      />
      <Foot problem={problem} enter="Add it" />
    </form>
  );
}

function Foot({ problem, enter, escape = "Close", children }: { problem: string; enter: string; escape?: string; children?: ReactNode }) {
  return (
    <footer>
      {problem && <span role="alert">{problem}</span>}
      <span>
        <kbd>Enter</kbd> {enter}
      </span>
      <span>
        <kbd>Esc</kbd> {escape}
      </span>
      <span className="end">{children}</span>
    </footer>
  );
}
