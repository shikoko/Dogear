import { useState } from "react";
import { copyText } from "./lib/clipboard";
import { goThere, type Way } from "./lib/there";
import { ThereButton } from "./ThereButton";
import { useKeys } from "./useKeys";

interface Props {
  way: Way | null;
  change: (asked: Promise<void>) => Promise<boolean>;
  /** T does the same. */
  keys?: boolean;
}

/** To the spot in the app where you made a note. It isn't there if nothing says where that is. */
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
  const went = way.goes ? going && "running" : copied && "copied";
  return <ThereButton way={way} went={went || undefined} isT={keys} onClick={() => void go()} />;
}
