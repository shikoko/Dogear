import { useState } from "react";
import type { Project } from "./lib/projects";

/** Where the browser keeps it, so that it's the same one the next time Dogear opens. */
const KEPT = "project";

/** The project the notebook is about: the only one, or the one you chose. Undefined for all of them. */
export function useProject(projects: Project[]) {
  const [chosen, setChosen] = useState(() => localStorage.getItem(KEPT));
  function choose(folder: string | null) {
    setChosen(folder);
    if (folder === null) localStorage.removeItem(KEPT);
    else localStorage.setItem(KEPT, folder);
  }
  const project = projects.length === 1 ? projects[0] : projects.find((it) => it.folder === chosen);
  return [project, choose] as const;
}
