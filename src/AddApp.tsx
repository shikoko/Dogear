import { type FormEvent, useEffect, useState } from "react";
import * as api from "./api";
import { PlusIcon } from "./icons";
import { suggestedProject } from "./lib/names";

interface Props {
  /** The apps on the list already. */
  listed: api.AppRule[];
  onAdd: (exe: string, project: string) => Promise<boolean>;
}

/** Chooses an app from the open ones, and the project its notes go to. */
export function AddApp({ listed, onAdd }: Props) {
  const [choosing, setChoosing] = useState(false);
  const [open, setOpen] = useState<api.Target[] | null>(null);
  const [exe, setExe] = useState("");
  const [project, setProject] = useState("");

  const look = () => void api.openApps().then(setOpen);
  useEffect(() => {
    if (!choosing) return;
    look();
    // Coming back to this window is when another app may have been opened.
    window.addEventListener("focus", look);
    return () => window.removeEventListener("focus", look);
  }, [choosing]);

  const apps = (open ?? []).filter((app) => !listed.some((rule) => rule.exe === app.exe));
  const chosen = apps.some((app) => app.exe === exe) ? exe : "";

  function choose(next: string) {
    setExe(next);
    setProject(suggestedProject(next));
  }

  async function add(event: FormEvent) {
    event.preventDefault();
    if (!(await onAdd(chosen, project))) return;
    choose("");
    setChoosing(false);
  }

  if (!choosing) {
    return (
      <button type="button" className="app add" onClick={() => setChoosing(true)}>
        <PlusIcon /> Add an open app
      </button>
    );
  }

  return (
    <form className="app add" onSubmit={(event) => void add(event)}>
      <select autoFocus aria-label="App" value={chosen} onChange={(event) => choose(event.target.value)}>
        <option value="">{open && apps.length === 0 ? "No other apps are open" : "Choose an open app"}</option>
        {apps.map((app) => (
          <option key={app.exe} value={app.exe}>
            {app.exe} ({app.title})
          </option>
        ))}
      </select>
      <input
        aria-label="Project"
        placeholder="Project"
        value={project}
        disabled={!chosen}
        onChange={(event) => setProject(event.target.value)}
      />
      <div>
        <button className="main" disabled={!chosen || !project.trim()}>
          Add
        </button>
        <button type="button" className="quiet" onClick={() => setChoosing(false)}>
          Cancel
        </button>
      </div>
    </form>
  );
}
