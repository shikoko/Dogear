import { type FormEvent, useEffect, useState } from "react";
import * as api from "./api";
import { PlusIcon } from "./icons";
import { suggestedProject } from "./lib/names";
import { useNameOf } from "./useNameOf";
import "./styles/pixel-button.css";

interface Props {
  /** The apps on the list already. */
  listed: api.AppRule[];
  onAdd: (exe: string, project: string) => Promise<boolean>;
}

/** Tells one open window from another. */
const name = (window: api.Target) => `${window.exe} ${window.title}`;

/** Chooses an app from the open ones, and the project its notes go to. */
export function AddApp({ listed, onAdd }: Props) {
  const [choosing, setChoosing] = useState(false);
  const [open, setOpen] = useState<api.Target[] | null>(null);
  const [picked, setPicked] = useState("");
  const [project, setProject] = useState("");
  const nameOf = useNameOf();

  const look = () => void api.openApps().then(setOpen);
  useEffect(() => {
    if (!choosing) return;
    look();
    // Coming back to this window is when another app may have been opened.
    window.addEventListener("focus", look);
    return () => window.removeEventListener("focus", look);
  }, [choosing]);

  const windows = (open ?? []).filter((window) => !listed.some((rule) => rule.exe === window.exe));
  const apps = [...new Set(windows.map((window) => window.exe))];
  const chosen = windows.find((window) => name(window) === picked)?.exe ?? "";
  const shared = windows.filter((window) => window.exe === chosen).length > 1;

  function choose(next: string) {
    setPicked(next);
    const window = windows.find((window) => name(window) === next);
    // A program shared by a game and its editor says nothing about the project: the title does.
    const shares = windows.filter((other) => other.exe === window?.exe).length > 1;
    const known = listed.map((rule) => nameOf(rule.project));
    setProject(suggestedProject((shares ? window?.title.split(" - ")[0] : window?.exe) ?? "", known));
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
      <select autoFocus aria-label="App" value={chosen && picked} onChange={(event) => choose(event.target.value)}>
        <option value="">{open && apps.length === 0 ? "No other apps are open" : "Choose an open app"}</option>
        {apps.map((exe) => (
          <optgroup key={exe} label={exe}>
            {windows
              .filter((window) => window.exe === exe)
              .map((window) => (
                <option key={name(window)} value={name(window)}>
                  {window.title}
                </option>
              ))}
          </optgroup>
        ))}
      </select>
      {shared && <small>Adds every window of {chosen}.</small>}
      <input
        aria-label="Project"
        placeholder="Project"
        value={project}
        disabled={!chosen}
        onChange={(event) => setProject(event.target.value)}
      />
      <div>
        <button className="pixel accent" disabled={!chosen || !project.trim()}>
          <span className="caps">Add</span>
        </button>
        <button type="button" className="quiet" onClick={() => setChoosing(false)}>
          <span className="caps">Cancel</span>
        </button>
      </div>
    </form>
  );
}
