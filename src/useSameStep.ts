import { useState } from "react";
import type { Step } from "./planApi";

/** A name for the step you're on that stays while you're on it. The agent can change its key while you're typing there. */
export function useSameStep(step: Step | undefined): string {
  const key = step?.key ?? "";
  const [now, setNow] = useState({ key, name: key });
  if (key === now.key) return now.name;
  const name = step?.was.includes(now.key) ? now.name : key;
  setNow({ key, name });
  return name;
}
