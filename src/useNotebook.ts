import { useCallback, useEffect, useState } from "react";
import * as api from "./api";

/** Everything the notebook shows, read again whenever the app says something changed. */
export function useNotebook() {
  const [now, setNow] = useState<api.Overview | null>(null);
  const [notes, setNotes] = useState<api.Listed[] | null>(null);
  const [problem, setProblem] = useState("");

  const load = useCallback(() => {
    void api.overview().then(setNow);
    void api.notes().then(setNotes);
  }, []);
  useEffect(() => {
    load();
    const listening = api.onChanged(load);
    return () => void listening.then((stop) => stop());
  }, [load]);

  /** Does it, and shows how things are after. True if it worked. */
  const change = useCallback(
    async (asked: Promise<void>): Promise<boolean> => {
      let failed = "";
      try {
        await asked;
      } catch (reason) {
        failed = String(reason);
      }
      setProblem(failed);
      load();
      return !failed;
    },
    [load],
  );

  return { now, notes, problem, change };
}
