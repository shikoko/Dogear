import type { ReactNode } from "react";
import type { Listed, Status } from "./api";
import { BarsDots, HomeDots, PlanDots, StatusDots } from "./dots";
import { AllIcon, PlusIcon } from "./icons";
import { GROUPS } from "./lib/notes";
import { keyOf, left, nameOf } from "./lib/plans";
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
  /** The ones to list. */
  plans: Plan[];
  /** The key of the plan that's showing, "" while you add one, and null while something else is showing. */
  planOn: string | null;
  onPlan: (plan: Plan) => void;
  onAddPlan: () => void;
  /** Which project it's about, at the top. */
  children: ReactNode;
}

export function Sidebar({ overall, onOverall, notes, status, onStatus, plans, planOn, onPlan, onAddPlan, children }: Props) {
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
      {plans.map((plan) => (
        <Item key={keyOf(plan)} on={planOn === keyOf(plan)} onClick={() => onPlan(plan)}>
          <PlanDots /> <b title={nameOf(plan)}>{plan.title || nameOf(plan)}</b> <span title="Steps left">{left(plan)}</span>
        </Item>
      ))}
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
