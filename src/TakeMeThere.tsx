import { useState } from "react";
import { RunningDots, ThereDots } from "./dots";
import { copyText } from "./lib/clipboard";
import { goThere, says, type Way } from "./lib/there";
import { useKeys } from "./useKeys";
import "./styles/pixel-button.css";
import "./styles/there.css";

interface Props {
  way: Way | null;
  change: (asked: Promise<void>) => Promise<boolean>;
  /** T does the same. */
  keys?: boolean;
}

/** To the spot in the app where you made a note, or where a step is tested. It isn't there if nothing says where that is. */
export function TakeMeThere({ way, change, keys = false }: Props) {
  const [going, setGoing] = useState(false);
  const [copied, setCopied] = useState(false);

  async function go() {
    if (!way || going) return;
    setGoing(true);
    const worked = await change(way.goes ? goThere(way) : copyText(way.command));
    setCopied(worked && !way.goes);
    setGoing(false);
  }
  useKeys(keys && way ? { t: () => void go() } : null);

  if (!way) return null;
  const { long, short } = says(way);
  const goes = way.note ? "Go back to where you made this note" : `Go where "${way.command}" takes you`;
  const done = copied && !way.goes;
  return (
    <button
      type="button"
      className="pixel there"
      title={way.goes ? goes : `Copy "${way.command}", to paste in the app`}
      aria-label={done ? "Copied" : long}
      aria-keyshortcuts={keys ? "T" : undefined}
      aria-busy={going}
      onClick={() => void go()}
    >
      {going && way.goes ? <RunningDots /> : <ThereDots />}
      <span className="either">
        <span className="caps long" aria-hidden={done}>
          {long}
        </span>
        <span className="caps short" aria-hidden={done}>
          {short}
        </span>
        <span className="caps" aria-hidden={!done}>
          Copied
        </span>
      </span>
      {keys && <kbd aria-hidden="true">T</kbd>}
    </button>
  );
}
