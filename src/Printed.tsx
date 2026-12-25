import { useEffect, useRef, useState } from "react";
import { DownDots, UpDots } from "./dots";
import { copyText } from "./lib/clipboard";
import { countOf } from "./lib/runs";
import type { Plan } from "./planApi";
import { type Line, openPrinted, printed, type Run, runInWords } from "./runApi";

interface Props {
  plan: Plan;
  run: Run;
  change: (asked: Promise<void>) => Promise<boolean>;
}

/** So many lines before an error are read with it. */
const BEFORE = 200;

/** What a command printed: a few lines that matter, and all of it if you ask. */
export function Printed({ plan, run, change }: Props) {
  const [whole, setWhole] = useState<Line[] | null>(null);
  /** Which of its errors you're at. */
  const [at, setAt] = useState(0);
  const [copied, setCopied] = useState(false);
  const { number, state, errors, excerpt } = run;
  const failed = state === "failed";
  const count = failed ? errors.length : 0;

  if (state === "running") {
    if (excerpt.length === 0) return null;
    return <Lines lines={excerpt} kind="live" />;
  }

  /** Reads the lines around this one. */
  async function read(line: number) {
    const from = Math.max(1, line - BEFORE);
    const texts = await printed(plan, number, from);
    setWhole(texts.map((text, index) => ({ number: from + index, text, error: failed && errors.includes(from + index) })));
  }

  // It opens at the first error, or at the end.
  const open = () => change(read(count > 0 ? (errors[0] ?? 1) : run.lines));

  async function goTo(next: number) {
    const line = errors[next];
    if (line === undefined) return;
    if (!whole?.some((it) => it.number === line) && !(await change(read(line)))) return;
    setAt(next);
  }

  const copy = () => void change(runInWords(plan, number).then(copyText)).then(setCopied);
  const target = count > 0 ? errors[at] : undefined;
  const more = run.lines > excerpt.length;
  return (
    <>
      {(whole || excerpt.length > 0) && <Lines lines={whole ?? excerpt} kind={whole ? "numbered" : failed ? "" : "end-of"} target={target} />}
      {(more || failed) && (
        <div className="foot">
          <span>
            {run.lines === 0 ? "It printed nothing" : countOf(run.lines)}
            {whole && count > 0 && `, error ${at + 1} of ${count}`}
          </span>
          <span className="end">
            {whole && count > 1 && (
              <>
                <button type="button" className="quiet square" title="The error before" aria-label="The error before" disabled={at === 0} onClick={() => void goTo(at - 1)}>
                  <UpDots />
                </button>
                <button type="button" className="quiet square" title="The next error" aria-label="The next error" disabled={at === count - 1} onClick={() => void goTo(at + 1)}>
                  <DownDots />
                </button>
              </>
            )}
            {(failed || whole) && (
              <button type="button" className="quiet" title="Copy what Claude is told about it" onClick={copy} onPointerLeave={() => setCopied(false)}>
                <span className="caps">{copied ? "Copied" : "Copy"}</span>
              </button>
            )}
            {whole && (
              <button type="button" className="quiet" onClick={() => void change(openPrinted(plan, number))}>
                <span className="caps">Open the file</span>
              </button>
            )}
            {(whole || more) && (
              <button type="button" className="quiet" onClick={() => (whole ? setWhole(null) : void open())}>
                <span className="caps">{whole ? "Show less" : "Show all"}</span>
              </button>
            )}
          </span>
        </div>
      )}
    </>
  );
}

/** `target` is the number of the line to go to. Without one that's the end. */
function Lines({ lines, kind, target }: { lines: Line[]; kind: "live" | "numbered" | "end-of" | ""; target?: number | undefined }) {
  const box = useRef<HTMLPreElement>(null);
  const first = lines[0]?.number;
  useEffect(() => {
    if (kind === "numbered") box.current?.closest(".runner")?.scrollIntoView({ block: "nearest" });
  }, [kind]);
  useEffect(() => {
    const it = box.current;
    if (kind !== "numbered" || !it) return;
    const line = it.querySelector<HTMLElement>("[data-target]");
    it.scrollTop = line ? line.offsetTop - it.clientHeight / 3 : it.scrollHeight;
  }, [kind, target, first]);
  return (
    // With the arrow keys you can scroll it.
    <pre className={`printed ${kind}`} ref={box} tabIndex={kind === "numbered" ? 0 : undefined}>
      {lines.map((line, index) => (
        <span
          key={line.number || index}
          className={line.error ? (line.number === target && kind === "numbered" ? "bad on" : "bad") : undefined}
          data-target={line.number === target || undefined}
        >
          {kind === "numbered" && <i>{line.number}</i>}
          <span>{line.text || " "}</span>
        </span>
      ))}
    </pre>
  );
}
