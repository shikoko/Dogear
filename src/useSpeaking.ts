import { useCallback, useEffect, useState } from "react";
import * as speech from "./speechApi";

/** If you can talk to the note box, read again whenever that changed. */
export function useSpeaking() {
  const [now, setNow] = useState<speech.Speaking | null>(null);
  const [problem, setProblem] = useState("");

  const load = useCallback(() => speech.speaking().then(setNow, (reason: unknown) => setProblem(String(reason))), []);
  useEffect(() => {
    void load();
    const listening = speech.onSpeaking(() => void load());
    return () => void listening.then((stop) => stop());
  }, [load]);

  /** Does it, and shows how things are after. */
  async function ask(asked: Promise<unknown>) {
    setProblem("");
    await asked.catch((reason: unknown) => setProblem(String(reason)));
    await load();
  }

  return { now, problem: problem || now?.problem, ask };
}
