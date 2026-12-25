import { type ReactNode, useState } from "react";
import type { Listed } from "./api";
import { NumberDots } from "./dots";
import { address } from "./lib/address";

interface Props {
  /** A note's picture, or a wall of lights. */
  behind: ReactNode;
  /** How many there are of what it's about, and what they are. */
  count?: number;
  what?: string;
  /** The number's colour. */
  colour?: string;
  title: string;
  words?: ReactNode;
  /** What to do. */
  children: ReactNode;
}

/** The one thing a page is about, over its whole width. */
export const BigPicture = ({ behind, count, what, colour = "", title, words, children }: Props) => (
  <div className="big-picture">
    {behind}
    <div className={`count ${colour}`}>
      {count !== undefined && (
        <>
          <NumberDots text={String(count)} size={6} /> <span className="caps">{what}</span>
        </>
      )}
    </div>
    <div className="over">
      <h1>{title}</h1>
      {words && <p>{words}</p>}
      {children}
    </div>
  </div>
);

/** Whether there's a picture of it. */
export const hasPicture = ({ note }: Listed) => !!(note.fixPicture || note.markedPicture || note.picture);

/** The note as it is once it's fixed, if Claude showed that, or else as you saw it. */
export function NotePicture({ listed }: { listed: Listed }) {
  const { fixPicture, markedPicture, picture } = listed.note;
  const [failed, setFailed] = useState<string[]>([]);
  const file = [fixPicture, markedPicture, picture].find((it) => it && !failed.includes(it));
  return file ? <img src={address(listed, file)} alt="" decoding="async" onError={() => setFailed([...failed, file])} /> : null;
}
