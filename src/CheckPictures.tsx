import { convertFileSrc } from "@tauri-apps/api/core";
import { type ReactNode, useState } from "react";
import type { Listed } from "./api";
import { ImageDots } from "./dots";
import { PlayIcon } from "./icons";
import { inFolder } from "./lib/notes";

type Which = "before" | "after";

/** What you saw and Claude's picture of it fixed, large. The video plays in place of yours, beside Claude's. */
export function CheckPictures({ listed }: { listed: Listed }) {
  const { picture, clip, fixPicture = "" } = listed.note;
  const [alone, setAlone] = useState<Which | null>(null);
  const [playing, setPlaying] = useState(false);
  const [broken, setBroken] = useState(false);
  const [missing, setMissing] = useState(false);
  const address = (file: string) => convertFileSrc(inFolder(listed, file));
  const pick = (which: Which) => () => setAlone(alone ? null : which);
  const after = missing ? "" : fixPicture;

  if (!picture && !clip && !fixPicture) return null;
  return (
    <>
      <div className={alone ? "pair alone" : "pair"}>
        {alone !== "after" && (
          <div className="side">
            {playing && <video src={address(clip)} autoPlay controls loop onError={() => setBroken(true)} />}
            {!playing && picture && (
              <Picture file={address(picture)} alt="The window when you made this note" alone={!!alone} onClick={pick("before")} />
            )}
            {!playing && !picture && <Nothing>No picture</Nothing>}
            <em>Before</em>
            {clip && !playing && (
              <button type="button" className="play" onClick={() => setPlaying(true)}>
                <PlayIcon /> Play the video
              </button>
            )}
          </div>
        )}
        {alone !== "before" && (
          <div className="side after">
            {after ? (
              <>
                <Picture
                  file={address(after)}
                  alt="Claude's picture of it fixed"
                  alone={!!alone}
                  onClick={pick("after")}
                  onError={() => {
                    setMissing(true);
                    setAlone(null);
                  }}
                />
                <em>After</em>
              </>
            ) : (
              <Nothing>No After picture</Nothing>
            )}
          </div>
        )}
      </div>
      {missing && (
        <p className="cant" role="alert">
          Claude said there&apos;s a picture of the fix, but {fixPicture} can&apos;t be shown.
        </p>
      )}
      {broken && (
        <p className="cant" role="alert">
          The video can&apos;t be played here. It&apos;s clip.mp4 in the note&apos;s folder.
        </p>
      )}
    </>
  );
}

interface PictureProps {
  file: string;
  alt: string;
  alone: boolean;
  onClick: () => void;
  onError?: () => void;
}

const Picture = ({ file, alt, alone, onClick, onError }: PictureProps) => (
  <button type="button" className="picture" title={alone ? "Show both" : "Show it larger"} onClick={onClick}>
    <img src={file} alt={alt} decoding="async" onError={onError} />
  </button>
);

const Nothing = ({ children }: { children: ReactNode }) => (
  <p className="none">
    <ImageDots /> {children}
  </p>
);
