import { AddApp } from "./AddApp";
import * as api from "./api";
import { AppCard } from "./AppCard";

interface Props {
  now: api.Overview;
  change: (asked: Promise<void>) => Promise<boolean>;
}

/** Which apps are recorded, and one more to add. */
export function RecordedApps({ now, change }: Props) {
  const { apps, paused } = now.settings;
  return (
    <>
      {apps.length === 0 && <p>None yet. Dogear records nothing until you add an app.</p>}
      <ul className="cards" aria-labelledby="page">
        {apps.map((app) => (
          <AppCard
            key={app.exe}
            app={app}
            recording={!paused && now.recording?.exe === app.exe}
            onRemove={() => void change(api.removeApp(app.exe))}
          />
        ))}
        <li>
          <AddApp listed={apps} onAdd={(exe, project) => change(api.addApp(exe, project))} />
        </li>
      </ul>
    </>
  );
}
