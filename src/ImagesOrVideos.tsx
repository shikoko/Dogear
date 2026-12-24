import { ImageDots, VideoDots } from "./dots";
import "./styles/images-or-videos.css";

interface Props {
  videos: boolean;
  onVideos: (videos: boolean) => void;
}

/** Changes both sides at once, so it's over the line between them. */
export const ImagesOrVideos = ({ videos, onVideos }: Props) => (
  <div className="images-or-videos" role="group" aria-label="What to show">
    <button type="button" aria-pressed={!videos} onClick={() => onVideos(false)}>
      <ImageDots /> <span>Images</span>
    </button>
    <button type="button" aria-pressed={videos} onClick={() => onVideos(true)}>
      <VideoDots /> <span>Videos</span>
    </button>
  </div>
);
