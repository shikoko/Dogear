import { ImageIcon, PlayIcon } from "./icons";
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
          <ImageIcon />
          Image
        </span>
      )}
      {video && (
        <span>
          <PlayIcon />
          Video{length > 0 && `, ${length} s`}
        </span>
      )}
    </span>
  );
}
