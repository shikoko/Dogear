import { type FocusEvent, useState } from "react";
import { ChooseDots, EyeDots, PencilDots } from "./dots";
import type { Project } from "./lib/projects";
import { Naming } from "./Naming";
import "./styles/pixel-button.css";
import "./styles/project-switch.css";

interface Props {
  projects: Project[];
  /** The one that's showing. Undefined for all of them. */
  project: Project | undefined;
  /** By its folder. Null for all of them. */
  onChoose: (folder: string | null) => void;
  /** What its name could be. */
  suggested: string;
  /** True if it worked. */
  onName: (name: string) => Promise<boolean>;
}

/** Which project the sidebar is about, the others to choose from, and a pencil to name it. */
export function ProjectSwitch({ projects, project, onChoose, suggested, onName }: Props) {
  const [open, setOpen] = useState(false);
  const [naming, setNaming] = useState(false);
  const several = projects.length > 1;

  function choose(folder: string | null) {
    setOpen(false);
    onChoose(folder);
  }

  function onLeave(event: FocusEvent<HTMLElement>) {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }

  if (naming && project) {
    return (
      <div className="project-switch" key={project.folder}>
        <Naming what="The project's name" name={suggested} longest={60} onName={onName} onEnd={() => setNaming(false)} />
      </div>
    );
  }

  return (
    <div
      className={several ? "project-switch" : "project-switch only"}
      onBlur={onLeave}
      onKeyDown={(event) => event.key === "Escape" && setOpen(false)}
    >
      <div className="chosen">
        <button
          type="button"
          className="pixel"
          title={several ? "Choose a project" : undefined}
          aria-expanded={several ? open : undefined}
          disabled={!several}
          onClick={() => setOpen(!open)}
        >
          <b>{project?.name ?? "All projects"}</b>
          {several && <ChooseDots />}
        </button>
        {project && (
          <button
            type="button"
            className="pen"
            title="Name this project"
            aria-label="Name this project"
            onClick={() => {
              setOpen(false);
              setNaming(true);
            }}
          >
            <PencilDots />
          </button>
        )}
      </div>
      {open && (
        <div className="menu">
          {projects.map((it) => (
            <button type="button" key={it.folder} aria-pressed={it === project} onClick={() => choose(it.folder)}>
              <b title={it.name}>{it.name}</b>
              {it.check > 0 && (
                <span className="to-check" title="To check">
                  <EyeDots /> {it.check}
                </span>
              )}
            </button>
          ))}
          <button type="button" aria-pressed={!project} onClick={() => choose(null)}>
            <b>All projects</b>
          </button>
        </div>
      )}
    </div>
  );
}
