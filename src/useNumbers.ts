import { useRef, useState } from "react";
import { runInApp } from "./api";
import { copyText } from "./lib/clipboard";
import type { Numbered } from "./lib/numbers";
import { goThere, says, type Way } from "./lib/there";
import { backToApp } from "./planApi";
import type { Been } from "./useBeen";

/** The app is running the command, it ran it, or the command is what you copied last. For a place: you're on the way, or
 * you've been there. */
export type Went = "running" | "worked" | "copied";

/** What a command's button says then. */
export const SAID: Record<Went, (text: string) => string> = {
  running: (text) => `Running ${text}`,
  worked: (text) => `${text} worked`,
  copied: (text) => `Copied ${text}`,
};

/** The same for a place. */
export const THERE: Record<Went, (way: Way) => string> = {
  running: () => "Going there",
  worked: (way) => `${says(way)} again`,
  copied: () => "Copied",
};

export interface Numbers {
  runs: (key: number) => boolean;
  went: (key: number) => Went | undefined;
  /** Why the app couldn't, until you press it again. */
  why: (key: number) => string;
  /** How to get there, if it's a place and not a command. */
  way: (key: number) => Way | undefined;
  /** The place that T goes to: the first one you haven't been to, or the first of all. Undefined if there are none. */
  next: number | undefined;
  /** `then` is for what's last in a step: once it worked, the small box closes. */
  press: (key: number, then?: () => void) => void;
}

/** The commands and places of a step, by their numbers in the small box. The box stays open, so that you can go on with the
 * next. In the notebook you click the ones that the app runs. Only the small box has `onProblem`. */
export function useNumbers(project: string, all: Numbered[], been: Been, onProblem?: (why: string) => void): Numbers {
  const [ran, setRan] = useState<Record<number, { went: Went | undefined; why: string }>>({});
  const [copied, setCopied] = useState(0);
  /** They run one after another, however quickly you press. */
  const before = useRef<Promise<void>>(Promise.resolve());
  const places = all.flatMap((it, index) => (it.way ? [index + 1] : []));

  const say = (key: number, went: Went | undefined, why = "") => setRan((now) => ({ ...now, [key]: { went, why } }));

  async function run(key: number, { text, way }: Numbered, then?: () => void) {
    try {
      await (way ? goThere(way, !!onProblem && !then) : runInApp(project, text));
      if (way) been.add(key, places);
      say(key, way ? undefined : "worked");
      then?.();
    } catch (reason) {
      say(key, undefined, String(reason));
      onProblem?.(String(reason));
    }
  }

  async function copy(key: number, { text, way }: Numbered, then?: () => void) {
    try {
      await copyText(text);
      setCopied(key);
      if (way) been.add(key, places);
      if (then) then();
      // Then the app has the keyboard, to paste it there.
      else if (onProblem) await backToApp();
    } catch (reason) {
      onProblem?.(String(reason));
    }
  }

  function press(key: number, then?: () => void) {
    const command = all[key - 1];
    if (!command || ran[key]?.went === "running") return;
    onProblem?.("");
    if (!command.runs) {
      void copy(key, command, then);
      return;
    }
    say(key, "running");
    before.current = before.current.then(() => run(key, command, then));
  }

  return {
    runs: (key) => all[key - 1]?.runs ?? false,
    went: (key) => ran[key]?.went ?? (copied === key ? "copied" : been.has(key) ? "worked" : undefined),
    why: (key) => ran[key]?.why ?? "",
    way: (key) => all[key - 1]?.way,
    next: places.find((key) => !been.has(key)) ?? places[0],
    press,
  };
}
