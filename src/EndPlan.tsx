import { canEnd } from "./lib/plans";
import type { Plan } from "./planApi";

/** Ends the plan, also with steps left, or goes on with one you ended. It isn't there once there's nothing left to end. */
export function EndPlan({ plan, onEnd }: { plan: Plan; onEnd: () => void }) {
  if (!canEnd(plan)) return null;
  const title = plan.ended ? "Puts it back with the plans to test" : "Puts it under Finished, with your answers. You can go on with it later";
  return (
    <button type="button" className="quiet" title={title} onClick={onEnd}>
      {plan.ended ? "Go on with it" : "End plan"}
    </button>
  );
}
