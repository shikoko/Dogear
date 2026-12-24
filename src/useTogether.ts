import { type SyntheticEvent, useCallback, useEffect, useRef } from "react";

/** The browser's HAVE_FUTURE_DATA. */
const CAN_PLAY = 3;

/** Keeps the videos that get its props together: they start once all can play, and pause and begin again as one. */
export function useTogether(playing: boolean, failed: number) {
  const videos = useRef(new Set<HTMLVideoElement>());
  const started = useRef(false);

  const ref = useCallback((video: HTMLVideoElement | null) => {
    if (!video) return;
    videos.current.add(video);
    return () => void videos.current.delete(video);
  }, []);

  const start = useCallback(() => {
    const all = [...videos.current];
    if (started.current || all.length === 0 || all.some((video) => video.readyState < CAN_PLAY)) return;
    started.current = true;
    all.forEach(play);
  }, []);

  useEffect(() => {
    if (!playing) started.current = false;
    // One that failed isn't waited for.
    else start();
  }, [playing, failed, start]);

  /** The other videos, if they aren't over. */
  const others = (event: SyntheticEvent<HTMLVideoElement>) =>
    [...videos.current].filter((video) => video !== event.currentTarget && !video.ended);

  /** Pauses them all, or plays on. */
  function toggle() {
    const all = [...videos.current];
    if (all.some((video) => !video.paused)) all.forEach((video) => video.pause());
    else all.filter((video) => !video.ended).forEach(play);
  }

  const props = {
    ref,
    onCanPlay: start,
    onPlay: (event: SyntheticEvent<HTMLVideoElement>) => others(event).filter((video) => video.paused).forEach(play),
    onPause: (event: SyntheticEvent<HTMLVideoElement>) => {
      // It also pauses when it's over.
      if (!event.currentTarget.ended) others(event).forEach((video) => video.pause());
    },
    onEnded: () => {
      const all = [...videos.current];
      // The shorter one waits for the longer one.
      if (all.every((video) => video.ended)) all.forEach(play);
    },
  };
  return { props, toggle };
}

function play(video: HTMLVideoElement) {
  // It's refused if the video goes away first.
  video.play().catch(() => {});
}
