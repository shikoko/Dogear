import { useState } from "react";
import { AddPlan } from "./AddPlan";
import * as api from "./api";
import { Checking } from "./Checking";
import { type Copied, CopyNew } from "./CopyNew";
import { copyText } from "./lib/clipboard";
import { type Filter, forClaude, grouped, keyOf, shown } from "./lib/notes";
import { current, keyOf as planKey } from "./lib/plans";
import { NoteList } from "./NoteList";
import { OpenNote } from "./OpenNote";
import { PlanPage } from "./PlanPage";
import { Settings } from "./Settings";
import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";
import { useNotebook } from "./useNotebook";
import "./styles/notebook.css";

/** The notebook window: the notes, or the settings, beside the sidebar. */
export function Notebook() {
  const { now, notes, plans, problem, change } = useNotebook();
  const [page, setPage] = useState<"notes" | "settings" | "plan" | null>(null);
  const [filter, setFilter] = useState<Filter>({ status: null, project: null });
  const [picked, setPicked] = useState("");
  /** The notes answered in this round of checking. */
  const [done, setDone] = useState<string[]>([]);
  const [copied, setCopied] = useState<Copied | null>(null);
  /** The plan that's showing: a project's newest if it has no name, and a new one if it has no project either. */
  const [planned, setPlanned] = useState({ project: "", name: "" });

  if (!now || !notes || !plans) return null;
  // The first thing to do is to add an app.
  const showing = page ?? (now.settings.apps.length === 0 && notes.length === 0 ? "settings" : "notes");
  const groups = grouped(shown(notes, filter));
  const listed = groups.flatMap((group) => group.notes);
  const open = listed.find((note) => keyOf(note) === picked) ?? listed[0];
  const checking = showing === "notes" && filter.status === "check";
  const ofProject = plans.filter((it) => it.project === planned.project);
  const plan = ofProject.find((it) => it.name === planned.name) ?? ofProject[0];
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
    show({ status: null, project: null });
    setPicked(keyOf(note));
  }

  function show(next: Filter) {
    // The round is over once you leave with nothing left to check.
    if (checking && next.status !== "check" && listed.length === 0) setDone([]);
    setFilter(next);
    setCopied(null);
    setPage("notes");
  }

  return (
    <>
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
          notes={notes}
          filter={showing === "notes" ? filter : null}
          onFilter={show}
          plans={current(plans)}
          planOf={showing === "plan" ? (plan?.project ?? "") : null}
          onPlan={showPlan}
        />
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
            projects={[...new Set([...now.settings.apps, ...notes, ...plans].map((it) => it.project))].sort()}
            change={change}
            onAdded={showPlan}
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
            onBack={() => show({ ...filter, status: null })}
          />
        )}
        {showing === "notes" && !checking && open && (
          <>
            <NoteList
              groups={groups}
              open={keyOf(open)}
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
    </>
  );
}
