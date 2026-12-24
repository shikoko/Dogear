import { getCurrentWindow } from "@tauri-apps/api/window";
import { useEffect, useState } from "react";
import type { Overview, Target } from "./api";
import { Wordmark } from "./dots";
import { CrossIcon, GearIcon, MaximizeIcon, MinimizeIcon, PauseIcon, PlayIcon, RestoreIcon } from "./icons";
import { useNameOf } from "./useNameOf";
import "./styles/top-bar.css";

interface Props {
  now: Overview;
  onPause: (paused: boolean) => void;
  /** The settings are showing. */
  settings: boolean;
  onSettings: () => void;
  onUpdate: () => void;
}

/** The notebook's title bar: the settings, what's being recorded now, and the window's own buttons. */
export function TopBar({ now, onPause, settings, onSettings, onUpdate }: Props) {
  const { paused } = now.settings;
  const nameOf = useNameOf();
  return (
    <header className="top-bar" data-tauri-drag-region>
      <Wordmark />
      <button
        type="button"
        className="quiet"
        title="Settings"
        aria-label="Settings"
        aria-pressed={settings}
        onClick={onSettings}
      >
        <GearIcon />
      </button>
      {now.update.stage === "ready" && (
        <button type="button" className="update" title={`Version ${now.update.found} is ready`} onClick={onUpdate}>
          Restart to update
        </button>
      )}
      <span className={now.recording && !paused ? "recording on" : "recording"} role="status">
        {recordingWords(now, nameOf)}
      </span>
      <button
        type="button"
        className="quiet"
        title={paused ? "Carry on recording" : "Pause recording"}
        aria-label={paused ? "Carry on recording" : "Pause recording"}
        onClick={() => onPause(!paused)}
      >
        {paused ? <PlayIcon /> : <PauseIcon />}
      </button>
      <WindowButtons />
    </header>
  );
}

function recordingWords({ settings, recording, waitingFor }: Overview, nameOf: (project: string) => string): string {
  const project = ({ exe }: Target) => {
    const app = settings.apps.find((app) => app.exe === exe);
    return app ? nameOf(app.project) : exe;
  };
  if (settings.paused) return "Recording is paused";
  if (waitingFor) return `Waiting for ${project(waitingFor)} to open`;
  return recording ? `Recording ${project(recording)}` : "Not recording";
}

/** Minimize, maximize and close, as the window has no frame of its own. */
function WindowButtons() {
  const [maximized, setMaximized] = useState(false);
  useEffect(() => {
    const update = () => void getCurrentWindow().isMaximized().then(setMaximized);
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  return (
    <div className="window-buttons">
      <button type="button" aria-label="Minimize" onClick={() => void getCurrentWindow().minimize()}>
        <MinimizeIcon />
      </button>
      <button
        type="button"
        aria-label={maximized ? "Restore" : "Maximize"}
        onClick={() => void getCurrentWindow().toggleMaximize()}
      >
        {maximized ? <RestoreIcon /> : <MaximizeIcon />}
      </button>
      <button type="button" className="close" aria-label="Close" onClick={() => void getCurrentWindow().close()}>
        <CrossIcon />
      </button>
    </div>
  );
}
