import type { Listed } from "./api";
import { address } from "./lib/address";
import { PreviewLabel } from "./PreviewLabel";

/** The fixes that didn't do it, and what you said about them. */
export function Tries({ listed }: { listed: Listed }) {
  return listed.note.stillWrong?.map((again, index) => (
    <section key={index}>
      {again.fix && (
        <>
          <h2>A fix that didn&apos;t do it</h2>
          <p>{again.fix}</p>
          {again.fixIsPreview && (again.fixVideo || again.fixPicture) && <PreviewLabel />}
          {again.fixVideo ? (
            <video src={address(listed, again.fixVideo)} aria-label="That fix" controls preload="metadata" />
          ) : (
            again.fixPicture && (
              <img src={address(listed, again.fixPicture)} alt="That fix" loading="lazy" />
            )
          )}
        </>
      )}
      <h2>What you said was still wrong</h2>
      <p>{again.text}</p>
      {again.clip ? (
        <video src={address(listed, again.clip)} aria-label="The app then" controls preload="metadata" />
      ) : (
        again.picture && <img src={address(listed, again.picture)} alt="The app then" loading="lazy" />
      )}
    </section>
  ));
}
