import type { Running } from "../api";

/** It can be pasted as it is: with a line break, it would be two commands. */
export const isOneLine = (command: string) => !/[\p{Cc}\p{Cf}]/u.test(command);

const firstWord = (command: string) => (command.trim().split(/\s+/)[0] ?? "").toLowerCase();

/** An app that's running says that it runs this one. running.rs says the same. */
export const runsIn = (project: string, command: string, apps: Running[]) =>
  isOneLine(command) &&
  apps.some((app) => app.project === project && (app.runsCommands ?? []).some((it) => it.toLowerCase() === firstWord(command)));
