import { ImageDots, VideoDots } from "./dots";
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
