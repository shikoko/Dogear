import { type FormEvent, type KeyboardEvent, type ReactNode, useCallback, useEffect, useState } from "react";
import * as api from "./api";
import { suggestedProject } from "./lib/names";
import { Tags } from "./Tags";
import "./styles/note.css";

/** The small window you type a note in. It's one window, hidden between notes. */
export function NoteBox() {
  const [note, setNote] = useState<api.NoteView | null>(null);

  const load = useCallback(() => void api.noteBox().then(setNote), []);

  useEffect(() => {
    load();
    const listening = api.onNoteBox(load);
    return () => void listening.then((stop) => stop());
  }, [load]);

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape" || event.isComposing) return;
      setNote(null);
      void api.discardNote();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!note) return null;
  return (
    <main className="note" key={note.number}>
      <div className="fold" aria-hidden="true" />
      {note.project === null ? (
        <AddFirst note={note} onAdded={setNote} />
      ) : (
        <Write note={note} project={note.project} onSaved={() => setNote((now) => (now?.number === note.number ? null : now))} />
      )}
    </main>
  );
}

function Write({ note, project, onSaved }: { note: api.NoteView; project: string; onSaved: () => void }) {
  const [text, setText] = useState("");
  const [problem, setProblem] = useState("");
  const [saving, setSaving] = useState(false);
  // While recording is paused there's neither an image nor a video.
  const something = note.picture !== "" || note.strip.length > 0;

  async function save() {
    if (saving) return;
    setSaving(true);
    try {
      await api.saveNote(text);
      onSaved();
    } catch (reason) {
      setProblem(String(reason));
      setSaving(false);
    }
  }

  function onKey(event: KeyboardEvent) {
    // While composing (Japanese, say), Enter picks a word.
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    void save();
  }

  return (
    <>
      <div className="middle">
        {something && (
          <div className="window">
            {note.picture && <img src={note.picture} alt="The window when you pressed the shortcut" />}
            <Tags image={note.picture !== ""} video={note.video && note.strip.length > 0} seconds={note.seconds} />
          </div>
        )}
        <label>
          <strong title={note.window}>{project}</strong>
          <textarea
            autoFocus
            aria-label="What's wrong?"
            placeholder="What's wrong?"
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={onKey}
          />
        </label>
      </div>
      {note.video && note.strip.length > 0 && (
        <div className="strip" aria-hidden="true">
          {note.strip.map((picture, index) => (
            <img key={index} src={picture} alt="" />
          ))}
        </div>
      )}
      <Foot problem={problem || note.problem} enter="Save">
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
  const [project, setProject] = useState(() => suggestedProject(note.exe));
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

function Foot({ problem, enter, children }: { problem: string; enter: string; children?: ReactNode }) {
  return (
    <footer>
      {problem && <span role="alert">{problem}</span>}
      <span>
        <kbd>Enter</kbd> {enter}
      </span>
      <span>
        <kbd>Esc</kbd> Close
      </span>
      <span className="end">{children}</span>
    </footer>
  );
}
