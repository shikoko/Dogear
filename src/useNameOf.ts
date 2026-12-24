import { createContext, useContext } from "react";

/** What you call the projects, by their folders' names. The ones you haven't named aren't in it. */
export const Names = createContext<Record<string, string>>({});

/** Gives what to call a project. */
export function useNameOf() {
  const names = useContext(Names);
  return (project: string) => names[project] ?? project;
}
