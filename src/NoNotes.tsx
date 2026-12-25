import type { ReactNode } from "react";
import type { Settings, Status } from "./api";
import type { Copied } from "./CopyNew";
import { StatusDots } from "./dots";
import { Empty } from "./Empty";
import { useNameOf } from "./useNameOf";

interface Props {
  /** Which notes there are none of. Null if there are none at all. */
  status: Exclude<Status, "check"> | null;
  settings: Settings;
  /** The new notes were just copied, so they're with Claude now. */
  copied: Copied | null;
  /** The notes can be from more than one project. */
  mixed: boolean;
  /** Copies the new notes. Nothing if there are none. */
  copyNew: ReactNode;
}

/** What the notebook shows when there's no note to list. */
export function NoNotes({ status, settings, copied, mixed, copyNew }: Props) {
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
  if (status === "fixed") {
    return (
      <Empty mood="awake" title="Nothing fixed yet">
        A note comes here once you&apos;ve checked it and it works.
      </Empty>
    );
  }
  return <FirstNote settings={settings} />;
}

/** How to make a note, when there are none. */
export function FirstNote({ settings, part }: { settings: Settings; part?: boolean }) {
  return (
    <Empty mood="waiting" title="No notes yet" part={part}>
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
