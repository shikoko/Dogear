import { type ReactNode, useEffect, useRef } from "react";
import type { Listed } from "./api";
import { StatusDots } from "./dots";
import { LeftIcon, RightIcon } from "./icons";
import type { Branch } from "./lib/checking";
import { keyOf } from "./lib/notes";
import { Thumbnail } from "./Thumbnail";

interface Props {
  branches: Branch[];
  /** The ones that are left. */
  waiting: Listed[];
  open: Listed;
  /** You're typing what's still wrong: an arrow would lose it. */
  still: boolean;
  onOpen: (listed: Listed) => void;
}

/** The arrows and how far you are, then every note to check, small, and the ones you've just done. */
export function CheckQueue({ branches, waiting, open, still, onOpen }: Props) {
  const at = waiting.indexOf(open);
  const current = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    void current.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [open]);

  const arrow = (name: string, key: string, listed: Listed | undefined, icon: ReactNode) => (
    <button
      type="button"
      title={name}
      aria-label={name}
      aria-keyshortcuts={key}
      disabled={!listed || still}
      onClick={() => listed && onOpen(listed)}
    >
      {icon}
    </button>
  );
  return (
    <nav className="queue" aria-label="Notes to check">
      <div className="steer">
        <span>
          {at + 1} of {waiting.length}
        </span>
        {arrow("Previous note", "ArrowLeft", waiting[at - 1], <LeftIcon />)}
        {arrow("Next note", "ArrowRight", waiting[at + 1], <RightIcon />)}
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
                    disabled={status !== "check"}
                    onClick={() => onOpen(listed)}
                  >
                    <Thumbnail listed={listed} />
                    {status !== "check" && <StatusDots status={status} />}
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
