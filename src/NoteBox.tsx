import { type FormEvent, type KeyboardEvent, useCallback, useEffect, useState } from "react";
import * as api from "./api";
import { suggestedProject } from "./lib/names";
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

  const clip = note.seconds >= 0.5 ? `with the last ${Math.round(note.seconds)} s` : "";
  return (
    <>
      <header>
        <strong>{project}</strong> <span title={note.window}>{note.window}</span>
      </header>
      <div className="middle">
        {note.picture && <img src={note.picture} alt="The window when you pressed the shortcut" />}
        <textarea
          autoFocus
          aria-label="What's wrong?"
          placeholder="What's wrong?"
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={onKey}
        />
      </div>
      <Foot problem={problem || note.problem} hint={`Enter saves ${clip}`.trim()} />
    </>
  );
}

function AddFirst({ note, onAdded }: { note: api.NoteView; onAdded: (note: api.NoteView | null) => void }) {
  const [project, setProject] = useState(() => suggestedProject(note.exe));
  const [problem, setProblem] = useState("");
  const [adding, setAdding] = useState(false);

  async function add(event: FormEvent) {
    event.preventDefault();
    if (adding) return;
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
      <header>
        <strong>Record {note.exe}?</strong>
      </header>
      <p>Dogear isn't recording this app. If you add it, its last seconds are kept while it's in front.</p>
      <label>
        Project
        <input
          autoFocus
          value={project}
          onChange={(event) => setProject(event.target.value)}
          onFocus={(event) => event.target.select()}
        />
        <button disabled={adding || !project.trim()}>Add</button>
      </label>
      <Foot problem={problem} hint="Enter adds it" />
    </form>
  );
}

function Foot({ problem, hint }: { problem: string; hint: string }) {
  return (
    <footer>
      {problem && <span role="alert">{problem}</span>}
      <span className="keys">{hint}, Esc closes</span>
    </footer>
  );
}
