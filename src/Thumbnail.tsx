import type { Listed } from "./api";
import { address } from "./lib/address";

/** The full-size picture comes last: it can be very big. */
export function Thumbnail({ listed }: { listed: Listed }) {
  const file = listed.note.thumbnail || listed.note.frames.at(-1) || listed.note.picture;
  return (
    <span className="thumbnail">
      {file && <img src={address(listed, file)} alt="" loading="lazy" decoding="async" />}
    </span>
  );
}
