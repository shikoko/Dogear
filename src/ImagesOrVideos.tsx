import { ImageDots, VideoDots } from "./dots";
import { Switch } from "./Switch";
import "./styles/images-or-videos.css";

interface Props {
  videos: boolean;
  onVideos: (videos: boolean) => void;
}

const CHOICES = [
  { is: false, name: "Images", picture: <ImageDots /> },
  { is: true, name: "Videos", picture: <VideoDots /> },
];

/** Changes both sides at once, so it's over the line between them. */
export const ImagesOrVideos = ({ videos, onVideos }: Props) => (
  <div className="images-or-videos">
    <Switch label="What to show" choices={CHOICES} chosen={videos} onChoose={onVideos} />
  </div>
);
