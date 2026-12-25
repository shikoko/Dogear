import { type FormEvent, useState } from "react";
import * as api from "./api";
import { Foot } from "./Foot";
import { suggestedProject } from "./lib/names";

/** The note box for an app that isn't on the list: nothing of it is recorded until you say so. */
export function AddFirst({ note, onAdded }: { note: api.NoteView; onAdded: (note: api.NoteView | null) => void }) {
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
      <Foot shortcut={note.shortcut} problem={problem} enter="Add it" />
    </form>
  );
}
