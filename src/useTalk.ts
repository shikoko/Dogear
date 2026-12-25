import { useEffect, useRef, useState } from "react";
import * as speech from "./speechApi";

/** Held for less than this, nothing was said. In milliseconds. */
const TAP = 400;

type By = "key" | "pointer";

interface Talk {
  number: number;
  /** What you hold down. */
  by: By;
  since: number;
  /** The microphone isn't open at once. */
  stage: "opening" | "listening" | "writing";
  /** How loud you were, the newest last. */
  loud: number[];
  microphone: string;
}

/** Tells one talk from the one before, also in the next note. */
let last = 0;

/** Hold Tab, talk, and let go: then `onWords` gets what you said. Without `on`, Tab does what it always does. */
export function useTalk(on: boolean, onWords: (words: string) => void) {
  const [now, setNow] = useState<Talk | null>(null);
  const [problem, setProblem] = useState("");
  const [tapped, setTapped] = useState(false);
  /** What's asked waits for what was asked before, or you'd have let go before it listens. */
  const asked = useRef(Promise.resolve());

  function ask(command: () => Promise<void>) {
    asked.current = asked.current.then(command).catch((reason: unknown) => end(String(reason)));
  }

  function end(why: string) {
    setNow(null);
    setProblem(why);
  }

  function start(by: By) {
    if (now) return;
    const number = ++last;
    setNow({ number, by, since: performance.now(), stage: "opening", loud: [], microphone: "" });
    setProblem("");
    setTapped(false);
    ask(() => speech.listenToMe(number));
  }

  function forget() {
    setNow(null);
    ask(speech.forgetIt);
  }

  /** True if there are words on their way. */
  function letGo(of?: By): boolean {
    if (!now) return false;
    if (now.stage === "writing" || (of && of !== now.by)) return true;
    if (performance.now() - now.since < TAP) {
      setTapped(true);
      forget();
      return false;
    }
    setNow({ ...now, stage: "writing" });
    ask(speech.writeItDown);
    return true;
  }

  function hear(told: speech.Told) {
    if (told.number !== now?.number) return;
    const { microphone } = now;
    if (told.told === "listening") {
      setNow((it) => it && { ...it, microphone: told.microphone, stage: it.stage === "opening" ? "listening" : it.stage });
    }
    if (told.told === "loud") setNow((it) => it && { ...it, loud: [...it.loud, told.loud].slice(-100) });
    // You've talked for as long as you can.
    if (told.told === "writing") setNow((it) => it && { ...it, stage: "writing" });
    if (told.told === "problem") end(told.problem);
    if (told.told === "said") {
      end(told.text ? "" : `No words were heard${microphone && ` through ${microphone}`}.`);
      if (told.text) onWords(told.text);
    }
  }

  const latest = useRef({ now, start, forget, letGo, hear });
  useEffect(() => {
    latest.current = { now, start, forget, letGo, hear };
  });

  useEffect(() => {
    if (!on) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.isComposing) return;
      if (event.key === "Escape" && latest.current.now) {
        // It's only for what you're saying, not for the note.
        event.preventDefault();
        event.stopImmediatePropagation();
        latest.current.forget();
      }
      if (event.key !== "Tab" || event.ctrlKey || event.altKey || event.shiftKey || event.metaKey) return;
      // Shift+Tab goes to the buttons, and from there Tab goes on as always.
      if (event.target instanceof Element && event.target.closest("button")) return;
      event.preventDefault();
      if (!event.repeat) latest.current.start("key");
    }
    const onKeyUp = (event: KeyboardEvent) => event.key === "Tab" && latest.current.letGo("key");
    const onPointerUp = () => latest.current.letGo("pointer");
    // The window doesn't get to know when you let go in another one.
    const onBlur = () => latest.current.letGo();
    // Before the note box gets the key.
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp, true);
    window.addEventListener("pointerup", onPointerUp, true);
    window.addEventListener("blur", onBlur);
    const listening = speech.onTalk((told) => latest.current.hear(told));
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyUp, true);
      window.removeEventListener("pointerup", onPointerUp, true);
      window.removeEventListener("blur", onBlur);
      void listening.then((stop) => stop());
      // The note was closed meanwhile.
      if (latest.current.now) void speech.forgetIt();
    };
  }, [on]);

  return { now, problem, tapped, start, letGo };
}
