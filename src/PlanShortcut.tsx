import { useState } from "react";
import * as api from "./api";
import { PlanDots } from "./dots";
import { ShortcutField } from "./ShortcutField";

interface Props {
  shortcut: string;
  change: (asked: Promise<void>) => Promise<boolean>;
}

/** What shows the step of your test plan, or that you don't want a shortcut for it. */
export function PlanShortcut({ shortcut, change }: Props) {
  const [problem, setProblem] = useState("");

  const set = (keys: string) => {
    setProblem("");
    void change(api.setPlanShortcut(keys).catch((reason: unknown) => setProblem(String(reason))));
  };

  return (
    <div className="choice plan-shortcut">
      <span>
        <PlanDots small /> <span className="caps">Test plan shortcut</span>
      </span>
      <div>
        <ShortcutField key={shortcut} name="Test plan shortcut" shortcut={shortcut} optional onChange={set} />
        {shortcut && (
          <button type="button" className="quiet" onClick={() => set("")}>
            Turn it off
          </button>
        )}
      </div>
      {problem ? (
        <p className="wrong" role="alert">
          {problem}
        </p>
      ) : (
        <p>Shows the step you&apos;re on, over the app. These keys do this only while there&apos;s a plan to test.</p>
      )}
    </div>
  );
}
