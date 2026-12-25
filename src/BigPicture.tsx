import { type ReactNode, useState } from "react";
import type { Listed, Status } from "./api";
import { NumberDots } from "./dots";
import { address } from "./lib/address";

interface Props {
  listed: Listed;
  /** How many notes like it there are. */
  count: number;
  status: Status;
  what: string;
  /** What to do. */
  children: ReactNode;
}

/** A note over the whole page. Fixed, if Claude showed that, or else as you saw it. */
export function BigPicture({ listed, count, status, what, children }: Props) {
  const { text, fix, fixPicture, markedPicture, picture } = listed.note;
  const [failed, setFailed] = useState<string[]>([]);
  const file = [fixPicture, markedPicture, picture].find((it) => it && !failed.includes(it));
  return (
    <div className="big-picture">
      {file && <img src={address(listed, file)} alt="" decoding="async" onError={() => setFailed([...failed, file])} />}
      <div className={`count status-${status}`}>
        <NumberDots text={String(count)} size={6} /> <span className="caps">{what}</span>
      </div>
      <div className="over">
        <h1>{listed.unreadable ? "This note can't be read" : text}</h1>
        {fix && <p>{fix}</p>}
        {children}
      </div>
    </div>
  );
}
