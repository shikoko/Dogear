import * as api from "./api";
import { AddApp } from "./AddApp";
import { AppCard } from "./AppCard";
import { ShortcutField } from "./ShortcutField";
import { Updates } from "./Updates";
import "./styles/settings.css";

interface Props {
  now: api.Overview;
  /** Does it, and shows how things are after. True if it worked. */
  change: (asked: Promise<void>) => Promise<boolean>;
}

/** Which apps are recorded, and how. */
export function Settings({ now, change }: Props) {
  const { settings } = now;
  const [shortest, longest] = now.secondsRange;
  return (
    <main className="settings">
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
          <p>
            Once for an <b>image</b>. Again, while the note box is open, to add a <b>video</b>: the last{" "}
            {settings.seconds} seconds, and the 3 after.
          </p>
        </div>
        <label className="choice">
          <span>Length of a video</span>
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

      <Updates update={now.update} auto={settings.autoUpdate} change={change} />
    </main>
  );
}

/** The lengths to choose from, with the one that's set, which can be any if it was typed into the file. */
function lengths(shortest: number, longest: number, set: number): number[] {
  const usual = [3, 5, 10, 15, 20, 30].filter((seconds) => seconds >= shortest && seconds <= longest);
  return [...new Set([...usual, set])].sort((a, b) => a - b);
}
