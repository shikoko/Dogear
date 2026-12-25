import { useEffect, useState } from "react";
import { took } from "./lib/runs";
import { type Told, toldRun } from "./runApi";
import { RunDots } from "./RunState";
import "./styles/strip.css";

/** The line over the app you're in when a command ends. It's only there for a few seconds, and can't be clicked. */
export function Strip() {
  const [told, setTold] = useState<Told | null>(null);
  useEffect(() => {
    void toldRun().then(setTold);
  }, []);
  if (!told) return null;
  return (
    <main className={`told is-${told.state}`} role="status">
      <RunDots state={told.state} small />
      <span className="says">
        <code>{told.command}</code>
        <span>{told.state === "failed" ? `failed after ${took(told.seconds)}` : `worked, in ${took(told.seconds)}`}</span>
      </span>
      {told.shortcut && <kbd>{told.shortcut}</kbd>}
    </main>
  );
}
