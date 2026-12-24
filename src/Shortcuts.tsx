import { useState } from "react";
import * as api from "./api";
import { ImageDots, VideoDots } from "./dots";
import { ShortcutField } from "./ShortcutField";
import "./styles/shortcuts.css";

interface Props {
  settings: api.Settings;
  change: (asked: Promise<void>) => Promise<boolean>;
}

/** One shortcut for both an image and a video, or one for each. */
export function Shortcuts({ settings, change }: Props) {
  const { shortcut, videoShortcut, seconds } = settings;
  /** You want two, and haven't pressed the second yet. Until then there's still one. */
  const [choosing, setChoosing] = useState(false);
  /** The second one from before, in case you want it back. */
  const [before, setBefore] = useState("");
  const [problem, setProblem] = useState("");
  const two = !!videoShortcut || choosing;
  const length = `the last ${seconds} seconds, and the 3 after`;

  /** What's wrong is said here, beside the shortcuts. */
  const set = (asked: Promise<void>) => {
    setProblem("");
    return change(asked.catch((reason: unknown) => setProblem(String(reason))));
  };

  function one() {
    setChoosing(false);
    setBefore(videoShortcut);
    if (videoShortcut) void set(api.setVideoShortcut(""));
    else setProblem("");
  }

  function both() {
    if (two) return;
    setChoosing(true);
    if (before) void set(api.setVideoShortcut(before));
  }

  return (
    <div className="choice shortcuts">
      <span id="shortcuts">Shortcuts</span>
      <div className="how-many" role="group" aria-labelledby="shortcuts">
        <button type="button" aria-pressed={!two} onClick={one}>
          One shortcut
        </button>
        <button type="button" aria-pressed={two} onClick={both}>
          Two shortcuts
        </button>
      </div>
      <div className="each">
        <div>
          <h3>
            <ImageDots /> <span className="caps">Image</span>
            {!two && (
              <>
                <VideoDots /> <span className="caps">Video</span>
              </>
            )}
          </h3>
          <ShortcutField
            name={two ? "Image shortcut" : "Shortcut"}
            shortcut={shortcut}
            onChange={(keys) => void set(api.setShortcut(keys))}
          />
          {two ? (
            <p>
              Makes a note with an <b>image</b>.
            </p>
          ) : (
            <p>
              Once for an <b>image</b>. Again, while the note box is open, to add a <b>video</b>: {length}.
            </p>
          )}
        </div>
        {two && (
          <div>
            <h3>
              <VideoDots /> <span className="caps">Video</span>
            </h3>
            <ShortcutField
              key={videoShortcut}
              name="Video shortcut"
              shortcut={videoShortcut}
              onChange={(keys) => void set(api.setVideoShortcut(keys))}
            />
            <p>
              Makes a note with a <b>video</b> too: {length}.
            </p>
          </div>
        )}
      </div>
      {problem && (
        <p className="wrong" role="alert">
          {problem}
        </p>
      )}
      {two && !problem && (
        <p>
          {videoShortcut
            ? "Pressed the wrong one? While the note box is open, the other one switches it."
            : "Until you choose one for a video, the first one still does both."}
        </p>
      )}
    </div>
  );
}
