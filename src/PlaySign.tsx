import { VideoDots } from "./dots";
import "./styles/play-sign.css";

interface Props {
  /** What it plays, for whoever can't see it. */
  label: string;
  title?: string;
  onPlay: () => void;
}

/** In the middle of a picture that has a video. */
export const PlaySign = ({ label, title, onPlay }: Props) => (
  <button type="button" className="play-sign" aria-label={label} title={title ?? label} onClick={onPlay}>
    <VideoDots size={4} />
  </button>
);
