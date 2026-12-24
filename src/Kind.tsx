import { ImageIcon, PlayIcon } from "./icons";
import "./styles/kind.css";

/** Says whether a note is an image or a video, the same way everywhere. */
export function Kind({ video, seconds = 0 }: { video: boolean; seconds?: number }) {
  const length = Math.round(seconds);
  return (
    <span className="kind">
      {video ? <PlayIcon /> : <ImageIcon />}
      {video ? "Video" : "Image"}
      {video && length > 0 && `, ${length} s`}
    </span>
  );
}
