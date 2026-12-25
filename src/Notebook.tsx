import { useState } from "react";
import { AddPlan } from "./AddPlan";
import * as api from "./api";
import { Checking } from "./Checking";
import { type Copied, CopyNew } from "./CopyNew";
import { Home } from "./Home";
import { copyText } from "./lib/clipboard";
import { type Filter, forClaude, grouped, keyOf, shown } from "./lib/notes";
import { keyOf as planKey } from "./lib/plans";
import { listedPlans, projectsOf, suggestedName } from "./lib/projects";
import { NoNotes } from "./NoNotes";
import { NoteList } from "./NoteList";
import { OpenNote } from "./OpenNote";
import { goToStep, type Plan } from "./planApi";
import { PlanPage } from "./PlanPage";
import { ProjectSwitch } from "./ProjectSwitch";
import { Settings } from "./Settings";
import { type Overall, Sidebar } from "./Sidebar";
import { Statistics } from "./Statistics";
import { TopBar } from "./TopBar";
import { Names } from "./useNameOf";
import { useNotebook } from "./useNotebook";
import { useProject } from "./useProject";
import "./styles/notebook.css";

/** The notebook window: Home, the notes, a plan, the statistics or the settings, beside the sidebar. */
export function Notebook() {
  const { now, notes, plans, fixed, problem, uncounted, change } = useNotebook();
  const [page, setPage] = useState<Overall | "notes" | "settings" | "plan" | null>(null);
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
  const showing = page ?? (now.settings.apps.length === 0 && notes.length === 0 ? "settings" : "home");
  const overall = showing === "home" || showing === "statistics" ? showing : null;
  const filter: Filter = { status, project: project?.folder ?? null };
  const ofChosen = <Of extends { project: string }>(all: Of[]) => all.filter((it) => !project || it.project === project.folder);
  const groups = grouped(shown(notes, filter));
  const listed = groups.flatMap((group) => group.notes);
  const fresh = shown(notes, { ...filter, status: "new" }).filter((it) => !it.unreadable);
  const open = listed.find((note) => keyOf(note) === picked) ?? listed[0];
  const checking = showing === "notes" && status === "check";
  const ofProject = plans.filter((it) => it.project === planned.project);
  const plan = ofProject.find((it) => it.name === planned.name) ?? ofProject[0];
  const planOn = showing === "plan" ? (plan ? planKey(plan) : "") : null;
  const problems = [problem, uncounted, now.settingsProblem, now.shortcutProblem, now.recordingProblem].filter(Boolean);

  /** Copies first: a note that says it's with Claude must have been given to it. */
  async function copyAll(together: api.Listed[]) {
    const give = async () => {
      for (const note of together) await api.givenToClaude(note);
    };
    const worked = await change(copyText(forClaude(together)).then(give));
    setCopied(worked ? { count: together.length, project: together[0]?.project ?? "" } : null);
  }
  const copyNew = (from: api.Listed[]) => (
    <CopyNew notes={from} copied={copied} onCopy={(together) => void copyAll(together)} />
  );

  function showPlan(project: string, name = "") {
    setPlanned({ project, name });
    setPage("plan");
  }

  async function goOn(plan: Plan, step?: string) {
    if (!step || (await change(goToStep(plan, step)))) showPlan(plan.project, plan.name);
  }

  function openOverall(page: Overall) {
    setCopied(null);
    setPage(page);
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
        // Again goes back to Home.
        onSettings={() => setPage(showing === "settings" ? "home" : "settings")}
        onUpdate={() => void change(api.restartToUpdate())}
      />
      {problems.map((words) => (
        <p className="problem" role="alert" key={words}>
          {words}
        </p>
      ))}
      <div className="notebook">
        <Sidebar
          overall={overall}
          onOverall={openOverall}
          notes={ofChosen(notes)}
          status={showing === "notes" ? status : undefined}
          onStatus={show}
          plans={listedPlans(ofChosen(plans), planOn)}
          planOn={planOn}
          onPlan={(it) => showPlan(it.project, it.name)}
          onAddPlan={() => showPlan("")}
        >
          {projects.length > 0 && (
            <ProjectSwitch
              projects={projects}
              project={project}
              onChoose={(folder) => {
                // Home and the statistics are about any project.
                if (!overall) show(null);
                chooseProject(folder);
              }}
              suggested={project ? suggestedName(project, notes) : ""}
              onName={(name) => change(api.nameProject(project?.folder ?? "", name))}
            />
          )}
        </Sidebar>
        {showing === "home" && (
          <Home
            notes={ofChosen(notes)}
            plans={ofChosen(plans)}
            fixed={ofChosen(fixed)}
            settings={now.settings}
            copied={copied}
            onCopy={(together) => void copyAll(together)}
            onStatus={show}
            onPlan={(it, step) => void goOn(it, step)}
            onAddPlan={() => showPlan("")}
            onStatistics={() => openOverall("statistics")}
          />
        )}
        {showing === "statistics" && <Statistics fixed={ofChosen(fixed)} notes={notes} onNote={openNote} />}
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
            notes={ofChosen(notes)}
            done={done}
            onDone={setDone}
            change={change}
            running={now.running}
            onBack={() => show(null)}
            onClaude={() => show("claude")}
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
              {copyNew(listed)}
            </NoteList>
            <OpenNote key={keyOf(open)} listed={open} change={change} running={now.running} />
          </>
        )}
        {showing === "notes" && status !== "check" && !open && (
          <NoNotes
            status={status}
            settings={now.settings}
            copied={copied}
            mixed={!project}
            before={ofChosen(fixed).length > 0}
            copyNew={fresh.length > 0 && copyNew(fresh)}
          />
        )}
      </div>
    </Names>
  );
}
