import { useState } from "react";
import { AddPlan } from "./AddPlan";
import * as api from "./api";
import { Checking } from "./Checking";
import { type Copied, CopyNew } from "./CopyNew";
import { copyText } from "./lib/clipboard";
import { type Filter, forClaude, grouped, keyOf, shown } from "./lib/notes";
import { keyOf as planKey } from "./lib/plans";
import { listedPlans, projectsOf, suggestedName } from "./lib/projects";
import { NoteList } from "./NoteList";
import { OpenNote } from "./OpenNote";
import { PlanPage } from "./PlanPage";
import { ProjectSwitch } from "./ProjectSwitch";
import { Settings } from "./Settings";
import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";
import { Names } from "./useNameOf";
import { useNotebook } from "./useNotebook";
import { useProject } from "./useProject";
import "./styles/notebook.css";

/** The notebook window: the notes, or the settings, beside the sidebar. */
export function Notebook() {
  const { now, notes, plans, problem, change } = useNotebook();
  const [page, setPage] = useState<"notes" | "settings" | "plan" | null>(null);
  const [status, setStatus] = useState<api.Status | null>(null);
  const [picked, setPicked] = useState("");
  /** The notes answered in this round of checking. */
  const [done, setDone] = useState<string[]>([]);
  const [copied, setCopied] = useState<Copied | null>(null);
  /** The plan that's showing: a project's newest if it has no name, and a new one if it has no project either. */
  const [planned, setPlanned] = useState({ project: "", name: "" });
  const projects = now && notes && plans ? projectsOf(now.settings, notes, plans) : [];
  const [project, chooseProject] = useProject(projects);

  if (!now || !notes || !plans) return null;
  // The first thing to do is to add an app.
  const showing = page ?? (now.settings.apps.length === 0 && notes.length === 0 ? "settings" : "notes");
  const filter: Filter = { status, project: project?.folder ?? null };
  const groups = grouped(shown(notes, filter));
  const listed = groups.flatMap((group) => group.notes);
  const open = listed.find((note) => keyOf(note) === picked) ?? listed[0];
  const checking = showing === "notes" && status === "check";
  const ofProject = plans.filter((it) => it.project === planned.project);
  const plan = ofProject.find((it) => it.name === planned.name) ?? ofProject[0];
  const planOn = showing === "plan" ? (plan ? planKey(plan) : "") : null;
  const problems = [problem, now.settingsProblem, now.shortcutProblem, now.recordingProblem].filter(Boolean);

  /** Copies first: a note that says it's with Claude must have been given to it. */
  async function copyAll(together: api.Listed[]) {
    const give = async () => {
      for (const note of together) await api.givenToClaude(note);
    };
    const worked = await change(copyText(forClaude(together)).then(give));
    setCopied(worked ? { count: together.length, project: together[0]?.project ?? "" } : null);
  }
  const copyNew = <CopyNew notes={listed} copied={copied} onCopy={(together) => void copyAll(together)} />;

  function showPlan(project: string, name = "") {
    setPlanned({ project, name });
    setPage("plan");
  }

  function openNote(note: api.Listed) {
    show(null);
    setPicked(keyOf(note));
  }

  function show(next: api.Status | null) {
    // The round is over once you leave with nothing left to check.
    if (checking && next !== "check" && listed.length === 0) setDone([]);
    setStatus(next);
    setCopied(null);
    setPage("notes");
  }

  return (
    <Names value={now.settings.names}>
      <TopBar
        now={now}
        onPause={(paused) => void change(api.setPaused(paused))}
        settings={showing === "settings"}
        // Again goes back to the notes.
        onSettings={() => setPage(showing === "settings" ? "notes" : "settings")}
        onUpdate={() => void change(api.restartToUpdate())}
      />
      {problems.map((words) => (
        <p className="problem" role="alert" key={words}>
          {words}
        </p>
      ))}
      <div className="notebook">
        <Sidebar
          notes={shown(notes, { ...filter, status: null })}
          status={showing === "notes" ? status : undefined}
          onStatus={show}
          plans={listedPlans(plans.filter((it) => !project || it.project === project.folder), planOn)}
          planOn={planOn}
          onPlan={(it) => showPlan(it.project, it.name)}
          onAddPlan={() => showPlan("")}
        >
          {projects.length > 0 && (
            <ProjectSwitch
              projects={projects}
              project={project}
              onChoose={(folder) => {
                show(null);
                chooseProject(folder);
              }}
              suggested={project ? suggestedName(project, notes) : ""}
              onName={(name) => change(api.nameProject(project?.folder ?? "", name))}
            />
          )}
        </Sidebar>
        {showing === "plan" && plan && (
          <PlanPage
            key={planKey(plan)}
            plan={plan}
            others={ofProject.filter((it) => it !== plan)}
            notes={notes}
            running={now.running}
            change={change}
            onPlan={(it) => showPlan(it.project, it.name)}
            onNote={openNote}
          />
        )}
        {showing === "plan" && !plan && (
          <AddPlan
            projects={projects.map((it) => it.folder)}
            current={project?.folder ?? null}
            change={change}
            onAdded={(added) => {
              if (project && project.folder !== added) chooseProject(added);
              showPlan(added);
            }}
          />
        )}
        {showing === "settings" && <Settings now={now} change={change} />}
        {checking && (
          <Checking
            key={filter.project}
            notes={shown(notes, { ...filter, status: null })}
            done={done}
            onDone={setDone}
            change={change}
            running={now.running}
            onBack={() => show(null)}
          />
        )}
        {showing === "notes" && !checking && open && (
          <>
            <NoteList
              groups={groups}
              open={keyOf(open)}
              mixed={!project}
              onOpen={(note) => {
                setPicked(keyOf(note));
                setCopied(null);
              }}
            >
              {copyNew}
            </NoteList>
            <OpenNote key={keyOf(open)} listed={open} change={change} running={now.running} />
          </>
        )}
        {showing === "notes" && !checking && !open && (
          <main className="nothing">
            {copyNew}
            <h2>{notes.length === 0 ? "No notes yet" : "Nothing here"}</h2>
            {notes.length === 0 && (
              <p>
                Press {now.settings.shortcut} in an app when you see something wrong, and say what it is.
                {now.settings.videoShortcut
                  ? ` Press ${now.settings.videoShortcut} instead to keep a video too.`
                  : " Press it again to keep a video too."}
              </p>
            )}
          </main>
        )}
      </div>
    </Names>
  );
}
