import * as api from "./api";
import { when } from "./lib/notes";
import "./styles/pixel-button.css";

interface Props {
  update: api.Update;
  auto: boolean;
  change: (asked: Promise<void>) => Promise<boolean>;
}

/** The version that's running, a newer one if there is one, and how Dogear looks for them. */
export function Updates({ update, auto, change }: Props) {
  const busy = update.stage === "checking" || update.stage === "downloading" || update.stage === "installing";
  return (
    <>
      <h2>Updates</h2>
      <div className="cards">
        <div className="choice">
          <span>Version {update.version}</span>
          <p aria-live="polite">{update.problem || words(update)}</p>
          {update.supported &&
            (update.stage === "ready" ? (
              <button type="button" className="pixel accent" onClick={() => void change(api.restartToUpdate())}>
                <span className="caps">Restart to update</span>
              </button>
            ) : (
              <button type="button" className="pixel" disabled={busy} onClick={() => void change(api.checkForUpdate())}>
                <span className="caps">Check for updates</span>
              </button>
            ))}
        </div>
        <label className="choice tick">
          <span>By itself</span>
          <p>
            <input
              type="checkbox"
              checked={auto}
              onChange={(event) => void change(api.setAutoUpdate(event.target.checked))}
            />
            Look for updates every six hours
          </p>
          <p>It only asks GitHub for the newest version. Nothing about you or your notes is sent.</p>
        </label>
        <label className="choice tick">
          <span>Betas</span>
          <p>
            <input
              type="checkbox"
              checked={update.betas}
              onChange={(event) => void change(api.setBetas(event.target.checked))}
            />
            Get versions before they&apos;re released
          </p>
          <p>There&apos;s one for each change, and it may have mistakes. Turning this off keeps the version you have.</p>
        </label>
      </div>
    </>
  );
}

function words({ supported, stage, found, checked }: api.Update): string {
  if (!supported) return "This copy was built from the source, so it doesn't update itself.";
  if (stage === "checking") return "Looking for a new version…";
  if (stage === "downloading") return `Downloading version ${found}…`;
  if (stage === "ready") return `Version ${found} is ready. It installs when you restart or quit Dogear.`;
  if (stage === "installing") return `Installing version ${found}…`;
  return checked ? `You have the newest version. Last checked: ${when(checked)}.` : "Not checked yet.";
}
