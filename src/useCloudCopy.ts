import { useCallback, useEffect, useState } from "react";
import * as api from "./api";
import * as cloud from "./cloudApi";

/** How the cloud copy is going, read again whenever that changed. */
export function useCloudCopy() {
  const [now, setNow] = useState<cloud.CloudCopy | null>(null);
  const [problem, setProblem] = useState("");

  const load = useCallback(() => cloud.cloudCopy().then(setNow, (reason: unknown) => setProblem(String(reason))), []);
  useEffect(() => {
    void load();
    // How much a project is changes with its notes.
    const listening = [cloud.onCloudCopy(() => void load()), api.onChanged(() => void load())];
    return () => listening.forEach((it) => void it.then((stop) => stop()));
  }, [load]);

  /** Does it, and shows how things are after. */
  async function ask(asked: Promise<unknown>) {
    setProblem("");
    await asked.catch((reason: unknown) => setProblem(String(reason)));
    await load();
  }

  return { now, problem, ask };
}
