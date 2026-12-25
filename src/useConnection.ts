import { useCallback, useEffect, useState } from "react";
import * as api from "./api";

/** Whether an AI can use Dogear by itself, read again whenever that may have changed. */
export function useConnection() {
  const [now, setNow] = useState<api.Connection | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  const load = useCallback(() => api.connection().then(setNow, (reason: unknown) => setProblem(String(reason))), []);
  useEffect(() => {
    void load();
    // You may just have connected it in Claude Code, or used it there.
    const again = () => void load();
    window.addEventListener("focus", again);
    const listening = api.onChanged(again);
    return () => {
      window.removeEventListener("focus", again);
      void listening.then((stop) => stop());
    };
  }, [load]);

  /** Does it, and shows how things are after. */
  async function ask(asked: () => Promise<void>) {
    setBusy(true);
    setProblem("");
    await asked().catch((reason: unknown) => setProblem(String(reason)));
    await load();
    setBusy(false);
  }

  return { now, busy, problem, ask };
}
