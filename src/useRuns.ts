import { useCallback, useEffect, useRef, useState } from "react";
import { onChanged } from "./api";
import { usesCode } from "./lib/runs";
import type { Plan } from "./planApi";
import { onRun, runCommand, type Runs, runsOf } from "./runApi";

/** How a plan's commands went and which branch the code is on, read again whenever that changes. Null for a plan that needs neither. */
export function useRuns(plan: Plan) {
  const [runs, setRuns] = useState<Runs | null>(null);
  const { project, name, unreadable } = plan;
  const has = !unreadable && usesCode(plan);
  const load = useCallback(async () => {
    // A plan that was just deleted has none.
    if (has) await runsOf({ project, name }).then(setRuns, () => setRuns(null));
  }, [project, name, has]);

  // The agent can change the plan's commands, too.
  useEffect(() => void load(), [load, plan]);
  useEffect(() => {
    if (!has) return;
    const listening = [onRun(() => void load()), onChanged(() => void load())];
    // While Dogear's windows are closed, it isn't told of every line.
    const onFocus = () => void load();
    window.addEventListener("focus", onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
      for (const it of listening) void it.then((stop) => stop());
    };
  }, [has, load]);

  /** Until it's known how things are after, another press does nothing. */
  const starting = useRef(false);
  const start = async (step: string, command: string) => {
    if (starting.current) return;
    starting.current = true;
    try {
      await runCommand({ project, name }, step, command);
    } finally {
      await load();
      starting.current = false;
    }
  };

  return { runs: has ? runs : null, start };
}
