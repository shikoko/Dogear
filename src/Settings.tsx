import { useCallback, useEffect, useState } from "react";
import * as api from "./api";
import { AddApp } from "./AddApp";
import { ShortcutField } from "./ShortcutField";
import "./styles/settings.css";

/** Which apps are recorded, how, and what's being recorded now. */
export function Settings() {
  const [now, setNow] = useState<api.Overview | null>(null);
  const [problem, setProblem] = useState("");

  const load = useCallback(() => void api.overview().then(setNow), []);
  useEffect(() => {
    load();
    const listening = api.onChanged(load);
    return () => void listening.then((stop) => stop());
  }, [load]);

  /** Does it, and shows how things are after. True if it worked. */
  async function change(asked: Promise<void>): Promise<boolean> {
    let failed = "";
    try {
      await asked;
    } catch (reason) {
      failed = String(reason);
    }
    setProblem(failed);
    load();
    return !failed;
  }

  if (!now) return null;
  const { settings } = now;
  const [shortest, longest] = now.secondsRange;
  const problems = [problem, now.settingsProblem, now.shortcutProblem, now.recordingProblem].filter(Boolean);
  return (
    <main className="settings">
      <RecordingNow now={now} onPause={(paused) => void change(api.setPaused(paused))} />
      {problems.map((words) => (
        <p className="problem" role="alert" key={words}>
          {words}
        </p>
      ))}

      <section aria-labelledby="apps">
        <h2 id="apps">Apps Dogear may record</h2>
        {settings.apps.length === 0 && <p>None yet. Dogear records nothing until you add an app.</p>}
        <ul>
          {settings.apps.map((app) => (
            <li key={app.exe}>
              <strong>{app.project}</strong>
              <span>{app.exe}</span>
              <button type="button" aria-label={`Remove ${app.exe}`} onClick={() => void change(api.removeApp(app.exe))}>
                Remove
              </button>
            </li>
          ))}
        </ul>
        <AddApp listed={settings.apps} onAdd={(exe, project) => change(api.addApp(exe, project))} />
      </section>

      <section aria-labelledby="making">
        <h2 id="making">Making a note</h2>
        <div className="row">
          <span>Shortcut</span>
          <ShortcutField shortcut={settings.shortcut} onChange={(keys) => void change(api.setShortcut(keys))} />
        </div>
        <label className="row">
          <span>Length of the clip</span>
          <select
            value={settings.seconds}
            onChange={(event) => void change(api.setSeconds(Number(event.target.value)))}
          >
            {lengths(shortest, longest, settings.seconds).map((seconds) => (
              <option key={seconds} value={seconds}>
                {seconds} seconds
              </option>
            ))}
          </select>
        </label>
        <div className="row">
          <span>Notes are saved in</span>
          <code>{now.folder}</code>
        </div>
      </section>
    </main>
  );
}

/** The lengths to choose from, with the one that's set, which can be any if it was typed into the file. */
function lengths(shortest: number, longest: number, set: number): number[] {
  const usual = [3, 5, 10, 15, 20, 30].filter((seconds) => seconds >= shortest && seconds <= longest);
  return [...new Set([...usual, set])].sort((a, b) => a - b);
}

function RecordingNow({ now, onPause }: { now: api.Overview; onPause: (paused: boolean) => void }) {
  const { settings, recording } = now;
  const project = settings.apps.find((app) => app.exe === recording?.exe)?.project;
  let words = "Not recording. No app on the list is in front.";
  if (settings.apps.length === 0) words = "Not recording. Add an app to begin.";
  if (settings.paused) words = "Recording is paused.";
  else if (recording) words = `Recording ${project ?? recording.exe}: ${recording.title}`;
  const on = recording !== null && !settings.paused;
  return (
    <div className={on ? "now on" : "now"}>
      <span role="status">{words}</span>
      <button type="button" onClick={() => onPause(!settings.paused)}>
        {settings.paused ? "Carry on recording" : "Pause recording"}
      </button>
    </div>
  );
}
