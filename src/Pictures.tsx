import { useState } from "react";
import type { Listed } from "./api";
import { BeforeAfter } from "./BeforeAfter";
import { HideDrawing } from "./HideDrawing";
import { PlayIcon } from "./icons";
import { address } from "./lib/address";
import { secondsFrom } from "./lib/notes";

/** When a frame was showing, counted from the shortcut. */
function timeOf(seconds: number | null): string {
  if (seconds === null) return "";
  return `${seconds > 0 ? "+" : ""}${seconds}s`;
}

function described(seconds: number | null): string {
  if (seconds === null) return "A moment from the video";
  return `${Math.abs(seconds)} seconds ${seconds > 0 ? "after" : "before"}`;
}

/** The big picture, the clip, and the clip's frames to step through. */
export function Pictures({ listed }: { listed: Listed }) {
  const { picture, markedPicture, clip, frames, fixPicture, fixVideo } = listed.note;
  const [playing, setPlaying] = useState(false);
  const [frame, setFrame] = useState("");
  const [broken, setBroken] = useState(false);
  const [clean, setClean] = useState(false);
  const large = frames.includes(frame);
  const fixed = !!fixPicture || !!fixVideo;
  const still = large ? frame : (!clean && markedPicture) || picture || frames.at(-1);

  if (!still && !clip && !fixed) return null;
  return (
    <>
      {fixed && !large && <BeforeAfter listed={listed} />}
      {(!fixed || large) && (
        <div className="shot">
          {playing && clip && <video src={address(listed, clip)} autoPlay controls loop onError={() => setBroken(true)} />}
          {!playing && still && <img src={address(listed, still)} alt="The window when you made this note" decoding="async" />}
          {fixed && (
            <button type="button" className="both" onClick={() => setFrame("")}>
              Before and after
            </button>
          )}
          {clip && !playing && !fixed && (
            <button type="button" className="play" onClick={() => setPlaying(true)}>
              <PlayIcon /> Play the video
            </button>
          )}
          {markedPicture && !large && !playing && <HideDrawing hidden={clean} onHide={setClean} />}
          {broken && playing && (
            <p role="alert">The video can&apos;t be played here. It&apos;s clip.mp4 in the note&apos;s folder.</p>
          )}
        </div>
      )}
      {frames.length > 1 && (
        <div className="frames">
          {frames.map((file) => (
            <button
              type="button"
              key={file}
              aria-label={described(secondsFrom(file))}
              aria-pressed={!playing && file === frame}
              onClick={() => {
                setPlaying(false);
                // Choosing it again goes back to the full-size picture.
                setFrame(file === frame && !playing ? "" : file);
              }}
            >
              <img src={address(listed, file)} alt="" decoding="async" />
              <small className={secondsFrom(file) === 0 ? "now" : undefined}>{timeOf(secondsFrom(file))}</small>
            </button>
          ))}
        </div>
      )}
    </>
  );
}
