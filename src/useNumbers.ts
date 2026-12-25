import { useRef, useState } from "react";
import { runInApp } from "./api";
import { copyText } from "./lib/clipboard";
import type { Numbered } from "./lib/inApp";
import { backToApp } from "./planApi";

/** The app is running the command, it ran it, or the command is what you copied last. */
export type Went = "running" | "worked" | "copied";

/** What a command's button says then. */
export const SAID: Record<Went, (text: string) => string> = {
  running: (text) => `Running ${text}`,
  worked: (text) => `${text} worked`,
  copied: (text) => `Copied ${text}`,
};

export interface Numbers {
  runs: (key: number) => boolean;
  went: (key: number) => Went | undefined;
  /** Why the app couldn't, until you press it again. */
  why: (key: number) => string;
  press: (key: number) => void;
}

/** The commands of a step, by their numbers in the small box. The box stays open, so that you can go on with the next. In the
 * notebook you click the ones that the app runs. */
export function useNumbers(project: string, all: Numbered[], onProblem?: (why: string) => void): Numbers {
  const [ran, setRan] = useState<Record<number, { went: Went | undefined; why: string }>>({});
  const [copied, setCopied] = useState(0);
  /** They run one after another, however quickly you press. */
  const before = useRef<Promise<void>>(Promise.resolve());

  const say = (key: number, went: Went | undefined, why = "") => setRan((now) => ({ ...now, [key]: { went, why } }));

  async function run(key: number, text: string) {
    try {
      await runInApp(project, text);
      say(key, "worked");
    } catch (reason) {
      say(key, undefined, String(reason));
      onProblem?.(String(reason));
    }
  }

  function press(key: number) {
    const command = all[key - 1];
    if (!command || ran[key]?.went === "running") return;
    onProblem?.("");
    if (command.runs) {
      say(key, "running");
      before.current = before.current.then(() => run(key, command.text));
      return;
    }
    // Then the app has the keyboard, to paste it there.
    const done = copyText(command.text).then(() => {
      setCopied(key);
      return backToApp();
    });
    done.catch((reason: unknown) => onProblem?.(String(reason)));
  }

  return {
    runs: (key) => all[key - 1]?.runs ?? false,
    went: (key) => ran[key]?.went ?? (copied === key ? "copied" : undefined),
    why: (key) => ran[key]?.why ?? "",
    press,
  };
}
