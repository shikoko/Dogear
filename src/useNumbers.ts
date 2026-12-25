import { useRef, useState } from "react";
import { runInApp } from "./api";
import { copyText } from "./lib/clipboard";
import type { Numbered } from "./lib/inApp";
import { backToApp } from "./planApi";

/** The app is running the command, it ran it, or the command is what you copied last. */
export type Went = "running" | "worked" | "copied";

export interface Numbers {
  runs: (key: number) => boolean;
  went: (key: number) => Went | undefined;
  press: (key: number) => void;
}

/** The commands of a step that have a number in the small box. The box stays open, so that you can go on with the next. */
export function useNumbers(project: string, all: Numbered[], onProblem: (why: string) => void): Numbers {
  const [ran, setRan] = useState<Record<number, Went | undefined>>({});
  const [copied, setCopied] = useState(0);
  /** They run one after another, however quickly you press. */
  const before = useRef<Promise<void>>(Promise.resolve());

  async function run(key: number, text: string) {
    try {
      await runInApp(project, text);
      setRan((now) => ({ ...now, [key]: "worked" }));
    } catch (reason) {
      setRan((now) => ({ ...now, [key]: undefined }));
      onProblem(String(reason));
    }
  }

  function press(key: number) {
    const command = all[key - 1];
    if (!command || ran[key] === "running") return;
    onProblem("");
    if (command.runs) {
      setRan((now) => ({ ...now, [key]: "running" }));
      before.current = before.current.then(() => run(key, command.text));
      return;
    }
    // Then the app has the keyboard, to paste it there.
    const done = copyText(command.text).then(() => {
      setCopied(key);
      return backToApp();
    });
    done.catch((reason: unknown) => onProblem(String(reason)));
  }

  return {
    runs: (key) => all[key - 1]?.runs ?? false,
    went: (key) => ran[key] ?? (copied === key ? "copied" : undefined),
    press,
  };
}
