import type { ReactNode } from "react";
import type { Listed } from "./api";
import { PlanDots, StatusDots } from "./dots";
import { AllIcon, PlusIcon } from "./icons";
import { type Filter, GROUPS, projects, shown } from "./lib/notes";
import { left } from "./lib/plans";
import type { Plan } from "./planApi";

interface Props {
  notes: Listed[];
  /** Null while something else than the notes is showing. */
  filter: Filter | null;
  onFilter: (filter: Filter) => void;
  /** Each project's newest plan. */
  plans: Plan[];
  /** The project whose plan is showing, or "" while you add one. */
  planOf: string | null;
  onPlan: (project: string) => void;
}

export function Sidebar({ notes, filter, onFilter, plans, planOf, onPlan }: Props) {
  const status = filter?.status ?? null;
  const project = filter?.project ?? null;
  const count = (wanted: Filter) => shown(notes, wanted).length;
  return (
    <nav className="sidebar" aria-label="Notebook">
      <h2>Test plans</h2>
      {plans.map((plan) => (
        <Item key={plan.project} on={planOf === plan.project} onClick={() => onPlan(plan.project)}>
          <PlanDots /> <b>{plan.project}</b> <span title="Steps left">{left(plan)}</span>
        </Item>
      ))}
      <Item on={planOf === ""} onClick={() => onPlan("")}>
        <PlusIcon /> <b>Add a plan</b>
      </Item>
      <h2>Notes</h2>
      <Item on={filter !== null && !status && !project} onClick={() => onFilter({ status: null, project: null })}>
        <AllIcon /> <b>All</b> <span>{notes.length}</span>
      </Item>
      {GROUPS.map((group) => (
        <Item
          key={group.status}
          on={status === group.status}
          onClick={() => onFilter({ status: group.status, project })}
        >
          <StatusDots status={group.status} /> <b>{group.name}</b> <span>{count({ status: group.status, project })}</span>
        </Item>
      ))}
      {notes.length > 0 && <h2>Projects</h2>}
      {projects(notes).map(([name, open]) => (
        <Item
          key={name}
          on={project === name}
          // Choosing it again shows every project.
          onClick={() => onFilter({ status, project: project === name ? null : name })}
        >
          <b>{name}</b> <span title="Not fixed yet">{open}</span>
        </Item>
      ))}
    </nav>
  );
}

function Item({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick}>
      {children}
    </button>
  );
}
