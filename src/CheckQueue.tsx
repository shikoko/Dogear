import { type ReactNode, useEffect, useRef } from "react";
import type { Listed } from "./api";
import { CrossDots, TickDots } from "./dots";
import { LeftIcon, RightIcon } from "./icons";
import type { Branch } from "./lib/checking";
import { keyOf } from "./lib/notes";
import { Thumbnail } from "./Thumbnail";

interface Props {
  branches: Branch[];
  /** In the same order, whether you've answered them or not. */
  all: Listed[];
  /** None at the end, where all the answers are. */
  open: Listed | undefined;
  /** You're typing what's still wrong: an arrow would lose it. */
  still: boolean;
  onOpen: (listed: Listed) => void;
  /** Goes to the end, once every note has an answer. */
  onEnd?: () => void;
}

/** The arrows and how far you are, then every note to check, small, answered or not. */
export function CheckQueue({ branches, all, open, still, onOpen, onEnd }: Props) {
  const at = open ? all.indexOf(open) : all.length;
  const current = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    void current.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [open]);

  const arrow = (name: string, key: string, go: (() => void) | undefined, icon: ReactNode) => (
    <button
      type="button"
      title={name}
      aria-label={name}
      aria-keyshortcuts={key}
      disabled={!go || still}
      onClick={go}
    >
      {icon}
    </button>
  );
  const [before, after] = [all[at - 1], all[at + 1]];
  return (
    <nav className="queue" aria-label="Notes to check">
      <div className="steer">
        <span>
          {open ? `${at + 1} of ${all.length}` : `All ${all.length}`}
        </span>
        {arrow("Previous note", "ArrowLeft", before && (() => onOpen(before)), <LeftIcon />)}
        {after || !open || !onEnd
          ? arrow("Next note", "ArrowRight", after && (() => onOpen(after)), <RightIcon />)
          : arrow("All your answers", "ArrowRight", onEnd, <RightIcon />)}
      </div>
      <div className="thumbs">
        {branches.map((branch) => (
          <section key={`${branch.project}/${branch.name}`}>
            <h2>{branch.name || "No branch given"}</h2>
            <div>
              {branch.notes.map((listed) => {
                const { text, status } = listed.note;
                return (
                  <button
                    type="button"
                    key={keyOf(listed)}
                    ref={listed === open ? current : undefined}
                    title={text}
                    aria-label={text}
                    aria-current={listed === open}
                    className={status === "check" ? undefined : status === "claude" ? "answered wrong" : "answered"}
                    onClick={() => onOpen(listed)}
                  >
                    <Thumbnail listed={listed} />
                    {status === "fixed" && <TickDots />}
                    {status === "claude" && <CrossDots />}
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </nav>
  );
}
