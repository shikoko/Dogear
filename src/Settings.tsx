import { useCallback, useEffect, useState } from "react";
import * as api from "./api";
import { AddApp } from "./AddApp";
import { AppCard } from "./AppCard";
import { ShortcutField } from "./ShortcutField";
import { TopBar } from "./TopBar";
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
    <>
      <TopBar now={now} onPause={(paused) => void change(api.setPaused(paused))} />
      <main className="settings">
        {problems.map((words) => (
          <p className="problem" role="alert" key={words}>
            {words}
          </p>
        ))}

        <h2 id="apps">Apps Dogear may record</h2>
        {settings.apps.length === 0 && <p>None yet. Dogear records nothing until you add an app.</p>}
        <ul className="cards" aria-labelledby="apps">
          {settings.apps.map((app) => (
            <AppCard
              key={app.exe}
              app={app}
              recording={!settings.paused && now.recording?.exe === app.exe}
              onRemove={() => void change(api.removeApp(app.exe))}
            />
          ))}
          <li>
            <AddApp listed={settings.apps} onAdd={(exe, project) => change(api.addApp(exe, project))} />
          </li>
        </ul>

        <h2>Making a note</h2>
        <div className="cards">
          <div className="choice">
            <span>Shortcut</span>
            <ShortcutField shortcut={settings.shortcut} onChange={(keys) => void change(api.setShortcut(keys))} />
          </div>
          <label className="choice">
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
          <div className="choice">
            <span>Notes are saved in</span>
            <strong className="folder">{now.folder}</strong>
          </div>
        </div>
      </main>
    </>
  );
}

/** The lengths to choose from, with the one that's set, which can be any if it was typed into the file. */
function lengths(shortest: number, longest: number, set: number): number[] {
  const usual = [3, 5, 10, 15, 20, 30].filter((seconds) => seconds >= shortest && seconds <= longest);
  return [...new Set([...usual, set])].sort((a, b) => a - b);
}
