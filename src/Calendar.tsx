import { type CSSProperties, type PointerEvent, useEffect, useRef, useState } from "react";
import type { Fixed } from "./api";
import { calendar, type Day, dayOf } from "./lib/statistics";
import "./styles/lights.css";

/** A year, if there's room for it. */
const MOST = 53;
const GAP = 3;
/** The smallest a day gets, and the room for the names of the days. */
const SMALLEST = 13;
const NAMES = 42;
/** The card over a day is this wide, and stays this far from the window's edges. */
const WIDTH = 190;
const EDGE = 12;

const month = (date: Date) => date.toLocaleDateString([], { month: "short" });
const inFull = (date: Date) => date.toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" });

/** A light for each day of the last year. The more notes were fixed, the brighter it is. */
export function Calendar({ fixed }: { fixed: Fixed[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [over, setOver] = useState<{ day: Day; place: CSSProperties } | null>(null);
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const watching = new ResizeObserver(() => setWidth(element.clientWidth));
    watching.observe(element);
    return () => watching.disconnect();
  }, []);

  const room = width - NAMES + GAP;
  const count = width === 0 ? MOST : Math.max(4, Math.min(MOST, Math.floor(room / (SMALLEST + GAP))));
  // Whole pixels of the screen, which can be smaller than the page's, or some days would look wider than others.
  const scale = window.devicePixelRatio || 1;
  const gap = Math.round(GAP * scale) / scale;
  const size = width === 0 ? SMALLEST : Math.floor((room / count) * scale) / scale - gap;
  const weeks = calendar(fixed, count);
  const days = weeks.flat();
  const best = days.reduce<Day | undefined>((a, b) => (a && a.fixed >= b.fixed ? a : b), undefined);
  const today = dayOf(new Date());
  // A month's name is over its first whole week. The one at the left edge may have no room before the next.
  const months = weeks.map((week, at) => (week[0] && week[0].date.getDate() <= 7 && at < count - 2 ? month(week[0].date) : ""));

  function point(event: PointerEvent<HTMLElement>, day: Day) {
    const place = event.currentTarget.getBoundingClientRect();
    const middle = place.left + place.width / 2 - WIDTH / 2;
    const left = Math.max(EDGE, Math.min(middle, window.innerWidth - WIDTH - EDGE));
    setOver({ day, place: { width: WIDTH, left, bottom: window.innerHeight - place.top + 8 } });
  }

  return (
    <div className="calendar" ref={box} style={{ "--day": `${size}px`, "--gap": `${gap}px` } as CSSProperties}>
      <div className="weeks" aria-hidden="true" onPointerLeave={() => setOver(null)}>
        <div className="names">
          <b />
          {weeks[0]?.map(({ date }, at) => <span key={at}>{at % 2 === 0 && date.toLocaleDateString([], { weekday: "short" })}</span>)}
        </div>
        {weeks.map((week, at) => (
          // Each at its own place, as the browser rounds, and that would add up over a year.
          <div key={at} style={{ right: (count - 1 - at) * (size + gap) }}>
            <b>{months[at]}</b>
            {week.map((day) => (
              <u
                key={dayOf(day.date)}
                className={`level-${day.level}${dayOf(day.date) === today ? " today" : ""}`}
                onPointerEnter={(event) => point(event, day)}
              />
            ))}
          </div>
        ))}
      </div>
      <footer>
        {best && best.fixed > 0 && (
          <span>
            Best day: {inFull(best.date)}, {best.fixed} fixed
          </span>
        )}
        <span className="scale" aria-hidden="true">
          Fewer {[0, 1, 2, 3, 4].map((level) => <u key={level} className={`level-${level}`} />)} More
        </span>
      </footer>
      {over && (
        <div className="light-card" style={over.place}>
          <small>{inFull(over.day.date)}</small>
          <p>{over.day.fixed === 0 ? "Nothing fixed" : `${over.day.fixed} fixed`}</p>
        </div>
      )}
    </div>
  );
}
