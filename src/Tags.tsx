import type { Listed } from "./api";
import { ImageDots, KindDots, VideoDots } from "./dots";
import { kindOf } from "./lib/labels";
import "./styles/tags.css";

interface Props {
  image: boolean;
  video: boolean;
  /** How long the video is, to say it. */
  seconds?: number;
}

/** What a note has, the same way everywhere. Nothing for a note with only words. */
export function Tags({ image, video, seconds = 0 }: Props) {
  const length = Math.round(seconds);
  if (!image && !video) return null;
  return (
    <span className="tags">
      {image && (
        <span>
          <ImageDots />
          <span className="caps">Image</span>
        </span>
      )}
      {video && (
        <span>
          <VideoDots />
          <span className="caps">
            Video{length > 0 && <>, <span className="length">{length}s</span></>}
          </span>
        </span>
      )}
    </span>
  );
}

/** For the list, where there's only room for one of them in words: what kind of note it is, if it's known. */
export function ShortTags({ note }: { note: Listed["note"] }) {
  const kind = kindOf(note);
  if (!kind && !note.picture && !note.clip) return null;
  return (
    <span className="tags">
      {kind && (
        <span>
          <KindDots kind={kind} small />
          <span className="caps">{kind}</span>
        </span>
      )}
      {note.picture && (
        <span className="only" title="Image">
          <ImageDots label="Image" />
        </span>
      )}
      {note.clip && (
        <span className="only" title="Video">
          <VideoDots label="Video" />
        </span>
      )}
    </span>
  );
}
