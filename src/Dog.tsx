import { type CSSProperties, memo, useEffect, useState } from "react";
import { type Beat, type Mood, MOODS, WATCHES } from "./dogPictures";
import { Dots } from "./dots";

const Picture = memo(Dots);

const still = () => !document.hasFocus() || window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Goes from one beat to the next, and after the last back to the one at `rest`. It only moves in the window you're using,
 *  so it takes nothing from a game in front of it. Behind one, it's at rest. */
function useBeat(beats: Beat[], rest: number): Beat {
  const [at, setAt] = useState(() => (still() ? rest : 0));

  useEffect(() => {
    if (beats.length < 2) return;
    let timer = 0;
    function show(now: number) {
      setAt(now);
      timer = window.setTimeout(() => show(still() || now + 1 === beats.length ? rest : now + 1), beats[now]!.ms);
    }
    show(still() ? rest : 0);
    return () => clearTimeout(timer);
  }, [beats, rest]);

  return beats[at] ?? beats[rest]!;
}

/** The dog, made of lights. */
export function Dog({ mood }: { mood: Mood }) {
  // An even number of pixels for each light keeps them all sharp on a screen at 150%.
  return <Picture rows={useBeat(MOODS[mood], 0).rows} size={6} className="dog" />;
}

const WATCHES_AND_WAGS = [...WATCHES, ...MOODS.happy];

/** The dog beside a tick on a wall of lights. It watches one that draws itself, and is happy with it from then on. */
export function DogByTick({ draws }: { draws: boolean }) {
  const { rows, up = 0 } = useBeat(draws ? WATCHES_AND_WAGS : MOODS.happy, draws ? WATCHES.length : 0);
  return (
    <div className="by-tick" style={{ "--up": up } as CSSProperties}>
      <Picture rows={rows} size={6} className="dog" />
    </div>
  );
}
