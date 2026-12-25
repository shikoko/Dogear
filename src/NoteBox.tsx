import { type KeyboardEvent, useCallback, useEffect, useRef, useState } from "react";
import { AddFirst } from "./AddFirst";
import * as api from "./api";
import { Canvas, type Shape, SmallPicture, Tools } from "./DrawOn";
import { Foot } from "./Foot";
import type { Mark, Size } from "./lib/marks";
import { draftAt, keyOf as planKey, left, stepsOf } from "./lib/plans";
import { resizeHidden } from "./lib/resize";
import { typeIn } from "./lib/typeIn";
import { backToStep } from "./planApi";
import { StepBox } from "./StepBox";
import { Tags } from "./Tags";
import { LetGo, Talk } from "./Talk";
import { useFit } from "./useFit";
import { useTalk } from "./useTalk";
import "./styles/note.css";

/** How much room the picture has in the small box, with and without the video's pictures under it. */
const small = (strip: boolean): Size => [204, strip ? 138 : 171];

/** Escape pressed again this soon after the box is small was meant for the large one. In milliseconds. */
const TWICE = 500;

/** What the empty box says. It takes a moment until it listens. */
const PLACEHOLDER = { opening: "What's wrong?", listening: "Listening…", writing: "Writing it down…" };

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
  /** The number of the box that a plan had something left in, so that reaching its end there is news. */
  const [unfinished, setUnfinished] = useState<number | null>(null);
  const drawing = note !== null && note.number === large;
  const box = useRef<HTMLElement>(null);
  const fitting = useFit(box, drawing || resizing ? null : note);

  const load = useCallback(async () => {
    const now = await api.noteBox();
    setNote(now);
    if (now?.plan && left(now.plan) > 0) setUnfinished(now.number);
  }, []);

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
    <main ref={box} className={`note${drawing ? " large" : ""}${resizing || fitting ? " resizing" : ""}`} key={note.number}>
      <div className="fold" aria-hidden="true" />
      {note.plan && (
        <StepBox
          key={`${planKey(note.plan)}/${note.plan.on}`}
          plan={note.plan}
          checks={note.checks}
          version={note.version}
          shortcut={note.planShortcut}
          running={note.running}
          draft={draftAt(drafts, stepsOf(note.plan).find((it) => it.key === note.plan?.on))}
          onDraft={(text) => setDrafts({ ...drafts, [note.plan?.on ?? ""]: text })}
          fresh={unfinished === note.number}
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

  const box = useRef<HTMLTextAreaElement>(null);
  /** Enter was pressed while you were talking, or before the words were there. */
  const thenSave = useRef(false);
  const talk = useTalk(note.talk, (words) => {
    if (!box.current) return;
    typeIn(box.current, words);
    setText(box.current.value);
    if (thenSave.current) void save(box.current.value);
  });
  const talking = talk.now !== null;
  const letGo = talk.now && talk.now.stage !== "writing" && <LetGo of={talk.now.by} />;
  useEffect(() => {
    if (!talking) thenSave.current = false;
  }, [talking]);

  async function save(words: string) {
    if (saving) return;
    setSaving(true);
    try {
      await api.saveNote(words, marks);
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
    thenSave.current = talk.letGo();
    if (!thenSave.current) void save(text);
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
        <div className="typing">
          <label>
            <strong title={note.window}>{note.step || project}</strong>
            <textarea
              ref={box}
              autoFocus
              aria-label="What's wrong?"
              placeholder={PLACEHOLDER[talk.now?.stage ?? "opening"]}
              value={text}
              onChange={(event) => setText(event.target.value)}
              onKeyDown={onKey}
            />
          </label>
          {note.talk && <Talk talk={talk} typed={text !== ""} />}
        </div>
        {drawing && <Tools shape={shape} onShape={setShape} />}
      </div>
      {strip && !drawing && (
        <div className="strip" aria-hidden="true">
          {note.strip.map((picture, index) => (
            <img key={index} src={picture} alt="" />
          ))}
        </div>
      )}
      <Foot
        shortcut={note.shortcut}
        problem={problem || talk.problem || note.problem}
        enter="Save"
        instead={letGo || undefined}
        escape={talking ? "Never mind" : drawing ? "Back to the small box" : note.back ? "Back" : "Close"}
      >
        {drawing && !talking && (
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
        {something && !talking && <Switch note={note} />}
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
