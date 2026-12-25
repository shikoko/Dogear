import { type ReactNode, useState } from "react";
import type { Listed, Status } from "./api";
import { BarsDots, DownDots, HomeDots, PlanDots, StatusDots, StepDots, UpDots } from "./dots";
import { AllIcon, PlusIcon } from "./icons";
import { GROUPS } from "./lib/notes";
import { inList, isGoing, keyOf, left, nameOf } from "./lib/plans";
import type { Plan } from "./planApi";

export type Overall = "home" | "statistics";

interface Props {
  /** Which of the two pages about all of it is showing, if one is. */
  overall: Overall | null;
  onOverall: (page: Overall) => void;
  /** The project's, or everyone's. */
  notes: Listed[];
  /** Which notes are showing: null for all of them, and undefined while something else is. */
  status: Status | null | undefined;
  onStatus: (status: Status | null) => void;
  /** The project's, or everyone's, in the order to list them. */
  plans: Plan[];
  /** The key of the plan that's showing, "" while you add one, and null while something else is showing. */
  planOn: string | null;
  onPlan: (plan: Plan) => void;
  onAddPlan: () => void;
  /** Which project it's about, at the top. */
  children: ReactNode;
}

export function Sidebar({ overall, onOverall, notes, status, onStatus, plans, planOn, onPlan, onAddPlan, children }: Props) {
  const [finished, setFinished] = useState(false);
  // The one you're looking at stays where it is.
  const going = plans.filter((plan) => isGoing(plan) || keyOf(plan) === planOn);
  const done = plans.filter((plan) => !going.includes(plan));
  const item = (plan: Plan) => (
    <Item key={keyOf(plan)} on={planOn === keyOf(plan)} onClick={() => onPlan(plan)}>
      <PlanDots /> <b title={[plan.title, nameOf(plan)].filter(Boolean).join("\n")}>{inList(plan)}</b>{" "}
      {isGoing(plan) ? (
        <span title="Steps left">{left(plan)}</span>
      ) : (
        <span title={left(plan) > 0 ? "You ended it" : "Finished"}>
          <StepDots kind={left(plan) > 0 ? "skipped" : "done"} small />
        </span>
      )}
    </Item>
  );
  return (
    <nav className="sidebar" aria-label="Notebook">
      {children}
      <Item on={overall === "home"} onClick={() => onOverall("home")}>
        <HomeDots /> <b>Home</b>
      </Item>
      <Item on={overall === "statistics"} onClick={() => onOverall("statistics")}>
        <BarsDots /> <b>Statistics</b>
      </Item>
      <h2>Test plans</h2>
      {going.map(item)}
      {done.length > 0 && (
        <button type="button" aria-expanded={finished} onClick={() => setFinished(!finished)}>
          {finished ? <UpDots /> : <DownDots />} <b>Finished</b> <span>{done.length}</span>
        </button>
      )}
      {finished && done.map(item)}
      <Item on={planOn === ""} onClick={onAddPlan}>
        <PlusIcon /> <b>Add a plan</b>
      </Item>
      <h2>Notes</h2>
      <Item on={status === null} onClick={() => onStatus(null)}>
        <AllIcon /> <b>All</b> <span>{notes.length}</span>
      </Item>
      {GROUPS.map((group) => (
        <Item key={group.status} on={status === group.status} onClick={() => onStatus(group.status)}>
          <StatusDots status={group.status} /> <b>{group.name}</b>{" "}
          <span>{notes.filter((it) => it.note.status === group.status).length}</span>
        </Item>
      ))}
    </nav>
  );
}

export function Item({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick}>
      {children}
    </button>
  );
}
