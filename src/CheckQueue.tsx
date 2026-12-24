import type { Listed } from "./api";
import { StatusDots } from "./dots";
import type { Branch } from "./lib/checking";
import { keyOf } from "./lib/notes";
import { Thumbnail } from "./Thumbnail";

interface Props {
  branches: Branch[];
  open: Listed | undefined;
  onOpen: (listed: Listed) => void;
}

/** Every note to check, small, and the ones you've just done. */
export function CheckQueue({ branches, open, onOpen }: Props) {
  return (
    <nav className="queue" aria-label="Notes to check">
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
    </nav>
  );
}
