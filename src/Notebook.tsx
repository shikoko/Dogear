import { useState } from "react";
import { AddPlan } from "./AddPlan";
import * as api from "./api";
import { Arrange } from "./Arrange";
import { Checking } from "./Checking";
import { type Copied, CopyNew } from "./CopyNew";
import { Home } from "./Home";
import { copyText } from "./lib/clipboard";
import { fitting, type Group, grouped, groupsBy, stillThere } from "./lib/arrange";
import { fieldsOf } from "./lib/facts";
import { partsOf } from "./lib/labels";
import { type Filter, forClaude, keyOf, shown } from "./lib/notes";
import { isGoing, keyOf as planKey, left, nextPart } from "./lib/plans";
import { projectsOf, suggestedName } from "./lib/projects";
import { NoneFit, NoNotes } from "./NoNotes";
import { NoteList } from "./NoteList";
import { OpenNote } from "./OpenNote";
import { goToStep, type Plan } from "./planApi";
import { PlanPage } from "./PlanPage";
import { ProjectSwitch } from "./ProjectSwitch";
import { Settings } from "./Settings";
import { type Overall, Sidebar } from "./Sidebar";
import { Statistics } from "./Statistics";
import { TopBar } from "./TopBar";
import { useArranged } from "./useArranged";
import { Names } from "./useNameOf";
import { useNotebook } from "./useNotebook";
import { useProject } from "./useProject";
import "./styles/notebook.css";

type Page = Overall | "notes" | "settings" | "plan";

/** The notebook window: Home, the notes, a plan, the statistics or the settings, beside the sidebar. */
export function Notebook() {
  const { now, notes, plans, fixed, problem, uncounted, change } = useNotebook();
  const [page, setPage] = useState<Page | null>(null);
  /** Where the settings were opened from. */
  const [before, setBefore] = useState<Page>("home");
  const [status, setStatus] = useState<api.Status | null>(null);
  const [picked, setPicked] = useState("");
  /** The notes answered in this round of checking. */
  const [done, setDone] = useState<string[]>([]);
  const [copied, setCopied] = useState<Copied | null>(null);
  /** The plan that's showing. A new one if it has no project. */
  const [planned, setPlanned] = useState({ project: "", name: "" });
  const projects = now && notes && plans ? projectsOf(now.settings, notes, plans) : [];
  const [project, chooseProject] = useProject(projects);
  const arranged = useArranged();

  if (!now || !notes || !plans) return null;
  // The first thing to do is to add an app.
  const showing = page ?? (now.settings.apps.length === 0 && notes.length === 0 ? "settings" : "home");
  const overall = showing === "home" || showing === "statistics" ? showing : null;
  const filter: Filter = { status, project: project?.folder ?? null };
  const ofChosen = <Of extends { project: string }>(all: Of[]) => all.filter((it) => !project || it.project === project.folder);
  const here = shown(notes, filter);
  const fields = fieldsOf(ofChosen(notes));
  const wanted = stillThere(arranged.wanted, fields, ofChosen(notes));
  const by = groupsBy(arranged.by, fields, here);
  const groups = grouped(fitting(here, wanted, fields), by, arranged.sort);
  const listed = groups.flatMap((group) => group.notes);
  const fresh = shown(notes, { ...filter, status: "new" }).filter((it) => !it.unreadable);
  const open = listed.find((note) => keyOf(note) === picked) ?? listed[0];
  const checking = showing === "notes" && status === "check";
  const ofProject = plans.filter((it) => it.project === planned.project);
  const plan = ofProject.find((it) => it.name === planned.name) ?? ofProject[0];
  const toTest = ofChosen(plans).filter((it) => it !== plan && isGoing(it) && left(it) > 0);
  const nextPlan = plan && (nextPart(plan, ofProject) ?? toTest.find((it) => it.project === plan.project) ?? toTest[0]);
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

  function showPlan(project: string, name: string) {
    setPlanned({ project, name });
    setPage("plan");
  }

  /** Opens the plan. It's the one you're testing from then on, so the small box over the app shows it too. */
  async function goOn(plan: Plan, step?: string) {
    const went = change(goToStep(plan, step ?? (plan.begun ? plan.on : "")));
    // The page starts at the step the plan is on.
    if (!step || (await went)) showPlan(plan.project, plan.name);
  }

  function openOverall(page: Overall) {
    setCopied(null);
    setPage(page);
  }

  /** Opens the settings, or goes back to where you were. */
  function toggleSettings() {
    if (showing === "settings") return setPage(before);
    setBefore(showing);
    setPage("settings");
  }

  function openNote(note: api.Listed) {
    show(null);
    setPicked(keyOf(note));
  }

  /** A part belongs to its project, so it changes there. */
  async function rename({ part = "", notes }: Group, name: string) {
    for (const folder of new Set(notes.map((it) => it.project))) {
      if (!(await change(api.renamePart(folder, part, name)))) return false;
    }
    return true;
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
        onSettings={toggleSettings}
        onUpdate={() => void change(api.restartToUpdate())}
      />
      {problems.map((words) => (
        <p className="problem" role="alert" key={words}>
          {words}
        </p>
      ))}
      <div className="notebook">
        {showing === "settings" ? (
          <Settings now={now} change={change} onBack={toggleSettings} />
        ) : (
          <Sidebar
            overall={overall}
            onOverall={openOverall}
            notes={ofChosen(notes)}
            status={showing === "notes" ? status : undefined}
            onStatus={show}
            plans={ofChosen(plans)}
            planOn={planOn}
            onPlan={(it) => void goOn(it)}
            onAddPlan={() => showPlan("", "")}
          >
            {projects.length > 0 && (
              <ProjectSwitch
                projects={projects}
                project={project}
                onChoose={(folder) => {
                  // Another project has its own parts.
                  arranged.onWanted({});
                  // Home and the statistics are about any project.
                  if (!overall) show(null);
                  chooseProject(folder);
                }}
                suggested={project ? suggestedName(project, notes) : ""}
                onName={(name) => change(api.nameProject(project?.folder ?? "", name))}
              />
            )}
          </Sidebar>
        )}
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
            onAddPlan={() => showPlan("", "")}
            onStatistics={() => openOverall("statistics")}
          />
        )}
        {showing === "statistics" && <Statistics fixed={ofChosen(fixed)} notes={notes} onNote={openNote} />}
        {showing === "plan" && plan && (
          <PlanPage
            key={planKey(plan)}
            plan={plan}
            others={ofProject.filter((it) => it !== plan)}
            next={nextPlan}
            onNext={() => (nextPlan ? void goOn(nextPlan) : openOverall("home"))}
            notes={notes}
            running={now.running}
            change={change}
            onPlan={(it) => void goOn(it)}
            onNote={openNote}
          />
        )}
        {showing === "plan" && !plan && (
          <AddPlan
            projects={projects.map((it) => it.folder)}
            current={project?.folder ?? null}
            change={change}
            onAdded={(added) => {
              if (project && project.folder !== added.project) chooseProject(added.project);
              showPlan(added.project, added.name);
            }}
          />
        )}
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
        {showing === "notes" && !checking && here.length > 0 && (
          <>
            <NoteList
              groups={groups}
              open={open ? keyOf(open) : ""}
              mixed={!project}
              onRename={rename}
              onOpen={(note) => {
                setPicked(keyOf(note));
                setCopied(null);
              }}
            >
              <Arrange notes={here} fields={fields} by={by} arranged={arranged} wanted={wanted} />
              {copyNew(listed)}
            </NoteList>
            {open ? (
              <OpenNote
                key={keyOf(open)}
                listed={open}
                parts={partsOf(notes.filter((it) => it.project === open.project))}
                change={change}
                running={now.running}
              />
            ) : (
              <NoneFit onAll={() => arranged.onWanted({})} />
            )}
          </>
        )}
        {showing === "notes" && status !== "check" && here.length === 0 && (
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
