import type { Listed, Running } from "./api";
import { running } from "./lib/version";

interface Props {
  listed: Listed;
  /** The versions of the apps that are running. */
  apps: Running[];
}

/** Stands out, because there's no use in checking a version without the fix. */
export function UpdateFirst({ listed, apps }: Props) {
  const { versions, older } = running(listed, apps);
  if (!older) return null;
  return (
    <p className="update-first">
      Update first: the fix is in {listed.note.fixVersion}, and you're running {versions}.
    </p>
  );
}

/** Where the fix is, if Claude said. */
export function WhereFixed({ listed, apps, branch }: Props & { branch?: string }) {
  const { fixVersion } = listed.note;
  const { versions, older } = running(listed, apps);
  if (!fixVersion && !branch) return null;
  return (
    <small>
      {fixVersion && (
        <>
          In version <b>{fixVersion}</b>
        </>
      )}
      {branch && (
        <>
          {fixVersion ? ", on" : "On"} the branch <b>{branch}</b>
        </>
      )}
      {/* They can't be compared, so you decide. */}
      {fixVersion && versions && older === undefined && `. You're running ${versions}.`}
    </small>
  );
}
