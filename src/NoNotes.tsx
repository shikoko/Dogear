import type { ReactNode } from "react";
import type { Settings, Status } from "./api";
import type { Copied } from "./CopyNew";
import { StatusDots } from "./dots";
import { Empty } from "./Empty";
import { KEPT_DAYS } from "./lib/notes";
import { useNameOf } from "./useNameOf";

interface Props {
  /** Which notes there are none of. Null if there are none at all. */
  status: Exclude<Status, "check"> | null;
  settings: Settings;
  /** The new notes were just copied, so they're with Claude now. */
  copied: Copied | null;
  /** The notes can be from more than one project. */
  mixed: boolean;
  /** Notes were fixed before, and are deleted now. */
  before: boolean;
  /** Copies the new notes. Nothing if there are none. */
  copyNew: ReactNode;
}

/** What the notebook shows when there's no note to list. */
export function NoNotes({ status, settings, copied, mixed, before, copyNew }: Props) {
  const nameOf = useNameOf();
  if (status === "new" && copied) {
    const { count, project } = copied;
    return (
      <Empty mood="happy" title={`Copied ${count === 1 ? "1 note" : `${count} notes`}`}>
        <span role="status">
          {mixed && `${count === 1 ? "It's" : "They're"} from ${nameOf(project)}. `}
          Paste {count === 1 ? "it" : "them"} to Claude.
        </span>
      </Empty>
    );
  }
  if (status === "new") {
    return (
      <Empty mood="awake" title="No new notes">
        Press <kbd>{settings.shortcut}</kbd> in an app when you see something wrong.
      </Empty>
    );
  }
  if (status === "claude") {
    return (
      <Empty mood="waiting" title="Claude has no notes" action={copyNew}>
        {copyNew
          ? "Copy your new notes for Claude, and they wait here until they're fixed."
          : "When you copy a note for Claude, it waits here until it's fixed."}
      </Empty>
    );
  }
  if (status === "fixed" && before) {
    return (
      <Empty mood="awake" title="Nothing fixed lately">
        A note you mark as fixed stays here for {KEPT_DAYS} days. After that, it still counts in Statistics.
      </Empty>
    );
  }
  if (status === "fixed") {
    return (
      <Empty mood="awake" title="Nothing fixed yet">
        A note comes here once you&apos;ve checked it and it works.
      </Empty>
    );
  }
  return <FirstNote settings={settings} before={before} />;
}

/** How to make a note, when there are none, or none any more. */
export function FirstNote({ settings, before, part }: { settings: Settings; before: boolean; part?: boolean }) {
  return (
    <Empty mood="waiting" title={before ? "No notes now" : "No notes yet"} part={part}>
      Press <kbd>{settings.shortcut}</kbd> in an app when you see something wrong, and say what it is.{" "}
      {settings.videoShortcut ? (
        <>
          Press <kbd>{settings.videoShortcut}</kbd> instead to keep a video too.
        </>
      ) : (
        "Press it again to keep a video too."
      )}
    </Empty>
  );
}

/** Check this, with nothing to check. `count` is how many notes Claude has. */
export function NothingToCheck({ count, onClaude }: { count: number; onClaude: () => void }) {
  if (count === 0) {
    return (
      <Empty mood="asleep" title="Nothing to check">
        Notes come here once Claude has fixed them.
      </Empty>
    );
  }
  return (
    <Empty
      mood="asleep"
      title="Nothing to check"
      action={
        <button type="button" className="pixel" onClick={onClaude}>
          <StatusDots status="claude" />
          <span className="caps">See what Claude has</span>
        </button>
      }
    >
      {count === 1
        ? "Claude has 1 note. It comes here once Claude has fixed it."
        : `Claude has ${count} notes. They come here as Claude fixes them.`}
    </Empty>
  );
}

/** There are notes, but none with everything you look for. */
export const NoneFit = ({ onAll }: { onAll: () => void }) => (
  <Empty
    mood="awake"
    title="No note has all of that"
    action={
      <button type="button" className="pixel" onClick={onAll}>
        <span className="caps">Show all the notes</span>
      </button>
    }
  />
);
