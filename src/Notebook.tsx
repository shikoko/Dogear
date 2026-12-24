import { useState } from "react";
import * as api from "./api";
import { Checking } from "./Checking";
import { copyText } from "./lib/clipboard";
import { type Filter, forClaude, grouped, keyOf, shown } from "./lib/notes";
import { NoteList } from "./NoteList";
import { OpenNote } from "./OpenNote";
import { Settings } from "./Settings";
import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";
import { useNotebook } from "./useNotebook";
import "./styles/notebook.css";

/** The notebook window: the notes, or the settings, beside the sidebar. */
export function Notebook() {
  const { now, notes, problem, change } = useNotebook();
  const [page, setPage] = useState<"notes" | "settings" | null>(null);
  const [filter, setFilter] = useState<Filter>({ status: null, project: null });
  const [picked, setPicked] = useState("");

  if (!now || !notes) return null;
  // The first thing to do is to add an app.
  const showing = page ?? (now.settings.apps.length === 0 && notes.length === 0 ? "settings" : "notes");
  const groups = grouped(shown(notes, filter));
  const listed = groups.flatMap((group) => group.notes);
  const open = listed.find((note) => keyOf(note) === picked) ?? listed[0];
  const checking = showing === "notes" && filter.status === "check";
  const problems = [problem, now.settingsProblem, now.shortcutProblem, now.recordingProblem].filter(Boolean);

  /** Copies first: a note that says it's with Claude must have been given to it. */
  function copyAll(together: api.Listed[]) {
    const give = async () => {
      for (const note of together) await api.givenToClaude(note);
    };
    return change(copyText(forClaude(together)).then(give));
  }

  function show(next: Filter) {
    setFilter(next);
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
        />
        {showing === "settings" && <Settings now={now} change={change} />}
        {checking && (
          <Checking key={filter.project} notes={shown(notes, { ...filter, status: null })} change={change} />
        )}
        {showing === "notes" && !checking && open && (
          <>
            <NoteList groups={groups} open={keyOf(open)} onOpen={(note) => setPicked(keyOf(note))} onCopy={copyAll} />
            <OpenNote key={keyOf(open)} listed={open} change={change} />
          </>
        )}
        {showing === "notes" && !checking && !open && (
          <main className="nothing">
            <h2>{notes.length === 0 ? "No notes yet" : "Nothing here"}</h2>
            {notes.length === 0 && (
              <p>
                Press {now.settings.shortcut} in an app when you see something wrong, and say what it is.
                Press it again to keep a video too.
              </p>
            )}
          </main>
        )}
      </div>
    </>
  );
}
