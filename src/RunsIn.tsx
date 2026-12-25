import { FolderDots, WarningDots } from "./dots";
import { isElsewhere } from "./lib/runs";
import type { Plan } from "./planApi";
import { chooseFolder, type Runs } from "./runApi";
import "./styles/run.css";

interface Props {
  plan: Plan;
  runs: Runs;
  change: (asked: Promise<void>) => Promise<boolean>;
}

/** Where the commands of a step run, and whether that's the right branch. */
export function RunsIn({ plan, runs, change }: Props) {
  const { folder, problem, branch } = runs;
  const elsewhere = isElsewhere(runs, plan);
  return (
    <div className={problem || elsewhere ? "runs-in is-off" : "runs-in"}>
      {problem || elsewhere ? <WarningDots /> : <FolderDots />}
      {problem ? <span className="why">{problem}</span> : <b>{folder}</b>}
      {!problem && elsewhere && (
        <span>
          is on {branch}, and this plan is for {plan.branch}
        </span>
      )}
      {!problem && !elsewhere && branch && <span>on {branch}</span>}
      <button type="button" className="quiet" title="Choose another folder" onClick={() => void change(chooseFolder(plan.project))}>
        Change
      </button>
    </div>
  );
}
