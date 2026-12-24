import { convertFileSrc } from "@tauri-apps/api/core";
import type { Listed } from "./api";
import { inFolder } from "./lib/notes";

/** The fixes that didn't do it, and what you said about them. */
export function Tries({ listed }: { listed: Listed }) {
  return listed.note.stillWrong?.map((again, index) => (
    <section key={index}>
      {again.fix && (
        <>
          <h2>A fix that didn&apos;t do it</h2>
          <p>{again.fix}</p>
          {again.fixVideo ? (
            <video src={convertFileSrc(inFolder(listed, again.fixVideo))} aria-label="That fix" controls preload="metadata" />
          ) : (
            again.fixPicture && (
              <img src={convertFileSrc(inFolder(listed, again.fixPicture))} alt="That fix" loading="lazy" />
            )
          )}
        </>
      )}
      <h2>What you said was still wrong</h2>
      <p>{again.text}</p>
    </section>
  ));
}
