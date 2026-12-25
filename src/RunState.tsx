import { RunningDots, StepDots } from "./dots";
import { howItWent } from "./lib/runs";
import type { Run } from "./runApi";
import "./styles/run-state.css";

const DOTS = { worked: "done", failed: "wrong", stopped: "skipped" } as const;

/** A turning ring, a tick, a cross, or a line for one you stopped. */
export const RunDots = ({ state, small = false }: { state: Run["state"]; small?: boolean }) =>
  state === "running" ? <RunningDots small={small} /> : <StepDots kind={DOTS[state]} small={small} />;

export const HowItWent = ({ run, now }: { run: Run; now: number }) => <span className="took">{howItWent(run, now)}</span>;
