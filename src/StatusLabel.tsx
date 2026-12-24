import type { Status } from "./api";
import { StatusDots } from "./dots";
import { GROUPS } from "./lib/notes";

/** Where a note stands, the same way everywhere. */
export function StatusLabel({ status }: { status: Status }) {
  return (
    <span className={`status status-${status}`}>
      <StatusDots status={status} />
      <span className="caps">{GROUPS.find((group) => group.status === status)?.name}</span>
    </span>
  );
}
