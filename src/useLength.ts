import { useEffect, useState } from "react";

/** How many seconds a video takes, once its file was asked. 0 until then, and if it can't be read. */
export function useLength(src: string): number {
  const [found, setFound] = useState({ src: "", seconds: 0 });

  useEffect(() => {
    if (!src) return;
    const video = document.createElement("video");
    const read = () => setFound({ src, seconds: Number.isFinite(video.duration) ? video.duration : 0 });
    video.addEventListener("loadedmetadata", read);
    video.preload = "metadata";
    video.src = src;
    return () => {
      video.removeEventListener("loadedmetadata", read);
      // Lets go of the file, which would else stay open until the browser tidies up.
      video.removeAttribute("src");
    };
  }, [src]);

  return found.src === src ? found.seconds : 0;
}
