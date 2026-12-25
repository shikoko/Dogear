import { useCallback, useEffect, useState } from "react";
import * as api from "./api";
import { type Plan, plans as readPlans } from "./planApi";

/** Everything the notebook shows, read again whenever the app says something changed. */
export function useNotebook() {
  const [now, setNow] = useState<api.Overview | null>(null);
  const [notes, setNotes] = useState<api.Listed[] | null>(null);
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [fixed, setFixed] = useState<api.Fixed[]>([]);
  const [problem, setProblem] = useState("");
  const [uncounted, setUncounted] = useState("");

  const load = useCallback(async () => {
    // All at once, or a note would be fixed a moment before its step is done.
    let broken = "";
    // The notes matter more than the numbers.
    const counted = api.fixedNotes().catch((reason) => {
      broken = String(reason);
      return [];
    });
    const [now, notes, plans, fixed] = await Promise.all([api.overview(), api.notes(), readPlans(), counted]);
    setNow(now);
    setNotes(notes);
    setPlans(plans);
    setFixed(fixed);
    setUncounted(broken);
  }, []);
  useEffect(() => {
    void load();
    const listening = api.onChanged(() => void load());
    return () => void listening.then((stop) => stop());
  }, [load]);

  /** Does it, and shows how things are after, before it says whether it worked. */
  const change = useCallback(
    async (asked: Promise<void>): Promise<boolean> => {
      let failed = "";
      try {
        await asked;
      } catch (reason) {
        failed = String(reason);
      }
      setProblem(failed);
      await load();
      return !failed;
    },
    [load],
  );

  return { now, notes, plans, fixed, problem, uncounted, change };
}
