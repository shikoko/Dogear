import { convertFileSrc } from "@tauri-apps/api/core";
import { type ReactNode, useState } from "react";
import type { Listed } from "./api";
import { ImageDots, VideoDots } from "./dots";
import { PlayIcon } from "./icons";
import { whyNoAfter } from "./lib/checking";
import { inFolder } from "./lib/notes";
import { useTogether } from "./useTogether";
import "./styles/before-after.css";

type Which = "before" | "after";

/** What you saw, and Claude's video or picture of it fixed, side by side. Both videos play together. */
export function BeforeAfter({ listed }: { listed: Listed }) {
  const { picture, clip, fixPicture = "", fixVideo = "", whyNoAfter: reason, clipSeconds } = listed.note;
  const [alone, setAlone] = useState<Which | null>(null);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState<{ listed: Listed; files: string[] }>({ listed, files: [] });
  // They're tried again when the notes were read again: a file may have come since.
  const files = failed.listed === listed ? failed.files : [];
  const good = (file: string) => (files.includes(file) ? "" : file);
  const fail = (file: string) => () => setFailed({ listed, files: [...files, file] });
  const address = (file: string) => convertFileSrc(inFolder(listed, file));
  const together = useTogether(playing, files.length);

  const sides = (["before", "after"] as const).filter((which) => !alone || alone === which);
  const videos = { before: good(clip), after: good(fixVideo) };
  const pictures = { before: good(picture), after: good(fixPicture) };
  const playable = sides.filter((which) => videos[which]);
  const names = { before: "The window when you made this note", after: "Claude's picture of it fixed" };

  function pick(which: Which) {
    setPlaying(false);
    setAlone(alone ? null : which);
  }

  if (!picture && !clip && !fixPicture && !fixVideo) return null;
  return (
    <>
      <div className={alone ? "pair alone" : "pair"}>
        {sides.map((which) => {
          const video = videos[which];
          const still = pictures[which];
          return (
            <div className={`side ${which}`} key={which}>
              {playing && video && (
                <video
                  src={address(video)}
                  aria-label={which === "before" ? "Your video" : "Claude's video of it fixed"}
                  controls
                  preload="auto"
                  onError={fail(video)}
                  {...together}
                />
              )}
              {!(playing && video) && (still || video) && (
                <button
                  type="button"
                  className="picture"
                  title={alone ? "Show both" : "Show it larger"}
                  aria-label={still ? undefined : "Claude's video of it fixed"}
                  onClick={() => pick(which)}
                >
                  {still ? (
                    <img src={address(still)} alt={names[which]} decoding="async" onError={fail(still)} />
                  ) : (
                    // Its first picture.
                    <video src={address(video)} muted preload="auto" onError={fail(video)} />
                  )}
                </button>
              )}
              {!still && !video && which === "before" && <Nothing video={false}>No picture</Nothing>}
              {!still && !video && which === "after" && (
                <Nothing video={clipSeconds > 0}>
                  {clipSeconds > 0 ? "No After video" : "No After picture"}
                  <small>{whyNoAfter(listed.note)}</small>
                </Nothing>
              )}
              {(still || video) && <em>{which === "before" ? "Before" : "After"}</em>}
              {!playing && which === playable[0] && (
                <button type="button" className="play" onClick={() => setPlaying(true)}>
                  <PlayIcon /> {playable.length > 1 ? "Play both videos" : "Play the video"}
                </button>
              )}
              {alone && (
                <button type="button" className="both" onClick={() => pick(which)}>
                  Before and after
                </button>
              )}
            </div>
          );
        })}
      </div>
      {files.map((file) => (
        <p className="cant" role="alert" key={file}>
          {file} in the note&apos;s folder can&apos;t be shown here.
        </p>
      ))}
      {reason && !fixVideo && fixPicture && <p className="why">{reason}</p>}
    </>
  );
}

const Nothing = ({ video, children }: { video: boolean; children: ReactNode }) => (
  <p className="none">
    {video ? <VideoDots /> : <ImageDots />}
    <span>{children}</span>
  </p>
);
