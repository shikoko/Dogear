import { type ReactNode, useState } from "react";
import type { Fixed, Listed } from "./api";
import { Calendar } from "./Calendar";
import { NumberDots } from "./dots";
import { Empty } from "./Empty";
import { type Best, byTries, inWords, lately, median, parts, perDay, records, tookOf, waitsOf } from "./lib/statistics";
import { Switch } from "./Switch";
import { Thumbnail } from "./Thumbnail";
import "./styles/page-top.css";
import "./styles/panels.css";
import "./styles/statistics.css";

interface Props {
  /** What was fixed in the project, or in all of them. */
  fixed: Fixed[];
  notes: Listed[];
  onNote: (note: Listed) => void;
}

const TIMES = [
  { is: 7, name: "7 days" },
  { is: 30, name: "30 days" },
  { is: null, name: "All" },
];

/** Looks back at what got fixed, with the notes you've deleted since. */
export function Statistics({ fixed, notes, onNote }: Props) {
  const [days, setDays] = useState<number | null>(30);

  if (fixed.length === 0) {
    return (
      <Empty mood="awake" title="Nothing fixed yet">
        Every note you mark as fixed is counted here, also after you delete it.
      </Empty>
    );
  }
  const seen = lately(fixed, days);
  const tries = byTries(seen);
  const first = tries[0] ?? 0;
  const took = median(seen.map(tookOf));
  const waits = seen.flatMap((it) => waitsOf(it) ?? []);
  const claude = median(waits.map((it) => it.claude));
  const check = median(waits.map((it) => it.check));

  return (
    <main className="statistics">
      <header className="page-top">
        <h1>Statistics</h1>
        <Switch label="Which days to count" choices={TIMES} chosen={days} onChoose={setDays} />
      </header>
      <div className="three">
        <Panel name="Fixed">
          <div className={seen.length > 0 ? "big status-fixed" : "big none"}>
            <NumberDots text={String(seen.length)} size={8} />
          </div>
          <p>{seen.length > 0 ? `${perDay(seen, days).toLocaleString([], { maximumFractionDigits: 1 })} a day` : "None in this time"}</p>
        </Panel>
        <Panel name="Fixed the first time">
          <div className={seen.length > 0 ? "big" : "big none"}>
            <NumberDots text={seen.length > 0 ? `${Math.round((first / seen.length) * 100)}%` : "-"} size={8} />
          </div>
          <p>{seen.length > 0 ? `${first} of ${seen.length}` : "None in this time"}</p>
        </Panel>
        <Panel name="From note to fixed">
          <div className={took === null ? "big none" : "big"}>
            {took === null && <NumberDots text="-" size={8} />}
            {took !== null &&
              parts(took).map(([count, unit]) => (
                <span key={unit}>
                  <NumberDots text={String(count)} size={8} /> <span className="unit">{unit}</span>
                </span>
              ))}
          </div>
          <p>{took === null ? "None in this time" : "Half of them took less"}</p>
        </Panel>
      </div>
      <Panel name="Fixed each day">
        <Calendar fixed={fixed} />
      </Panel>
      <div className="three">
        <Panel name="How many tries">
          <Bars
            most={15}
            rows={["First", "Second", "Third", "More"].map((name, at) => ({ name, value: tries[at] ?? 0, said: String(tries[at]), className: "status-fixed" }))}
          />
        </Panel>
        <Panel name="Where the time goes">
          {claude !== null && check !== null ? (
            <Bars
              most={7}
              rows={[
                { name: "With Claude", value: claude, said: inWords(claude), className: "status-claude" },
                { name: "To check", value: check, said: inWords(check), className: "status-check" },
              ]}
            />
          ) : (
            <p>Counted for the notes that Claude gets from now on.</p>
          )}
        </Panel>
        <Panel name="Records">
          <div className="records">
            {records(seen, notes).map((it) => (
              <Record key={it.name} best={it} onNote={onNote} />
            ))}
          </div>
        </Panel>
      </div>
    </main>
  );
}

const Panel = ({ name, children }: { name: string; children: ReactNode }) => (
  <section className="panel">
    <h2>{name}</h2>
    {children}
  </section>
);

interface Row {
  name: string;
  value: number;
  /** The value in words. */
  said: string;
  className: string;
}

/** Rows of lights. The longest one has `most` of them. */
function Bars({ rows, most }: { rows: Row[]; most: number }) {
  const longest = Math.max(1, ...rows.map((it) => it.value));
  return (
    <dl className="bars">
      {rows.map(({ name, value, said, className }) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd aria-hidden="true" className={className} style={{ gridTemplateColumns: `repeat(${most}, minmax(0, 8px))` }}>
            {Array.from({ length: Math.ceil((value / longest) * most) }, (_, at) => (
              <i key={at} />
            ))}
          </dd>
          <dd>{said}</dd>
        </div>
      ))}
    </dl>
  );
}

function Record({ best: { name, note }, onNote }: { best: Best; onNote: (note: Listed) => void }) {
  if (!note) {
    return (
      <div className="card">
        <span className="words">
          <strong>A note you deleted</strong>
          <small>{name}</small>
        </span>
      </div>
    );
  }
  return (
    <button type="button" className="card" onClick={() => onNote(note)}>
      <Thumbnail listed={note} />
      <span className="words">
        <strong>{note.note.text}</strong>
        <small>{name}</small>
      </span>
    </button>
  );
}
