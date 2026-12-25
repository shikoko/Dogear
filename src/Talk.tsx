import { Dots, MicDots } from "./dots";
import type { useTalk } from "./useTalk";
import "./styles/talk.css";

const WIDE = 41;
/** The rows above the middle one, and as many are below it. */
const HIGH = 3;

/** Your voice in little lights, a column for each moment, with the newest on the right. */
function Voice({ loud }: { loud: number[] }) {
  const columns = [...Array<number>(WIDE).fill(0), ...loud].slice(-WIDE).map((it) => Math.round(it * HIGH));
  const rows = Array.from({ length: 2 * HIGH + 1 }, (_, row) => {
    const away = Math.abs(row - HIGH);
    return columns.map((high) => (high > 0 && away <= high ? "#" : away === 0 ? "o" : ".")).join("");
  });
  return <Dots rows={rows} size={5} className="voice" label="Listening" />;
}

interface Props {
  talk: ReturnType<typeof useTalk>;
  /** Something is typed already, so the box itself can't say what's happening. */
  typed: boolean;
}

/** Under your words: which key to hold to talk, and that it hears you while you do. */
export function Talk({ talk, typed }: Props) {
  const { now, tapped, start } = talk;
  if (now?.stage === "writing") {
    return (
      <p className="talk" role="status">
        {typed && (
          <>
            <MicDots /> Writing it down…
          </>
        )}
      </p>
    );
  }
  if (now) return <Voice loud={now.loud} />;
  return (
    <button
      type="button"
      className="switch talk"
      // Its key is Tab, so Tab doesn't have to come by here.
      tabIndex={-1}
      // Keeps the caret where you're typing.
      onMouseDown={(event) => event.preventDefault()}
      onPointerDown={(event) => event.button === 0 && start("pointer")}
    >
      <MicDots /> Hold <kbd>Tab</kbd> {tapped ? "while you talk" : "to talk"}
    </button>
  );
}

/** What to do once you've said it. */
export const LetGo = ({ of }: { of: "key" | "pointer" }) => (
  <>
    Let go {of === "key" && <>of <kbd>Tab</kbd> </>}to write it down
  </>
);
