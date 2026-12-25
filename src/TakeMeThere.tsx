import { useState } from "react";
import * as api from "./api";
import { RunningDots, ThereDots } from "./dots";
import { copyText } from "./lib/clipboard";
import { wayThere } from "./lib/there";
import { useKeys } from "./useKeys";
import "./styles/pixel-button.css";
import "./styles/there.css";

interface Props {
  listed: api.Listed;
  /** The apps that are running and tell Dogear about themselves. */
  running: api.Running[];
  change: (asked: Promise<void>) => Promise<boolean>;
  /** T does the same. */
  keys?: boolean;
}

/** Back to the spot in the app where you made a note. It isn't there if the app didn't say where that was. */
export function TakeMeThere({ listed, running, change, keys = false }: Props) {
  const [going, setGoing] = useState(false);
  const [copied, setCopied] = useState(false);
  const way = wayThere(listed, running);

  async function go() {
    if (!way || going) return;
    setGoing(true);
    const worked = await change(way.goes ? api.takeMeThere(listed) : copyText(way.command));
    setCopied(worked && !way.goes);
    setGoing(false);
  }
  useKeys(keys && way ? { t: () => void go() } : null);

  if (!way) return null;
  const says = way.goes ? "Take me there" : "Copy the way there";
  const done = copied && !way.goes;
  return (
    <button
      type="button"
      className="pixel there"
      title={way.goes ? "Go back to where you made this note" : `Copy "${way.command}", to paste in the app`}
      aria-label={done ? "Copied" : says}
      aria-keyshortcuts={keys ? "T" : undefined}
      aria-busy={going}
      onClick={() => void go()}
    >
      {going && way.goes ? <RunningDots /> : <ThereDots />}
      <span className="either">
        <span className="caps" aria-hidden={done}>
          {says}
        </span>
        <span className="caps" aria-hidden={!done}>
          Copied
        </span>
      </span>
      {keys && <kbd aria-hidden="true">T</kbd>}
    </button>
  );
}
