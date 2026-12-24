import type { ReactNode } from "react";
import type { Listed } from "./api";
import { StatusDots } from "./dots";
import { AllIcon } from "./icons";
import { type Filter, GROUPS, projects, shown } from "./lib/notes";

interface Props {
  notes: Listed[];
  /** Null while the settings are showing. */
  filter: Filter | null;
  onFilter: (filter: Filter) => void;
}

export function Sidebar({ notes, filter, onFilter }: Props) {
  const status = filter?.status ?? null;
  const project = filter?.project ?? null;
  const count = (wanted: Filter) => shown(notes, wanted).length;
  return (
    <nav className="sidebar" aria-label="Notebook">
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
