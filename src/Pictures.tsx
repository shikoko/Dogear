import { convertFileSrc } from "@tauri-apps/api/core";
import { useState } from "react";
import type { Listed } from "./api";
import { PlayIcon } from "./icons";
import { inFolder, secondsFrom } from "./lib/notes";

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
  const { picture, clip, frames, clipSeconds } = listed.note;
  const [playing, setPlaying] = useState(false);
  const [frame, setFrame] = useState("");
  const [broken, setBroken] = useState(false);
  const address = (file: string) => convertFileSrc(inFolder(listed, file));
  const still = frames.includes(frame) ? frame : picture || frames.at(-1);
  const seconds = Math.round(clipSeconds);

  if (!still && !clip) return null;
  return (
    <>
      <div className="shot">
        {playing && clip ? (
          <video src={address(clip)} autoPlay controls loop onError={() => setBroken(true)} />
        ) : (
          still && <img src={address(still)} alt="The window when you made this note" decoding="async" />
        )}
        {clip && !playing && (
          <button type="button" className="play" onClick={() => setPlaying(true)}>
            <PlayIcon /> Play {seconds > 1 ? `the last ${seconds} seconds` : "the video"}
          </button>
        )}
        {broken && playing && (
          <p role="alert">The video can&apos;t be played here. It&apos;s clip.mp4 in the note&apos;s folder.</p>
        )}
      </div>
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
              <img src={address(file)} alt="" decoding="async" />
              <small className={secondsFrom(file) === 0 ? "now" : undefined}>{timeOf(secondsFrom(file))}</small>
            </button>
          ))}
        </div>
      )}
    </>
  );
}
