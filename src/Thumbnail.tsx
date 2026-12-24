import { convertFileSrc } from "@tauri-apps/api/core";
import type { Listed } from "./api";
import { inFolder } from "./lib/notes";

/** The full-size picture comes last: it can be very big. */
export function Thumbnail({ listed }: { listed: Listed }) {
  const file = listed.note.thumbnail || listed.note.frames.at(-1) || listed.note.picture;
  return (
    <span className="thumbnail">
      {file && <img src={convertFileSrc(inFolder(listed, file))} alt="" loading="lazy" decoding="async" />}
    </span>
  );
}
