import { type FormEvent, type KeyboardEvent, useState } from "react";
import { CopyDots } from "./dots";
import { copyText } from "./lib/clipboard";
import { addPlan, planGuide } from "./planApi";
import { useNameOf } from "./useNameOf";
import "./styles/open-note.css";
import "./styles/pixel-button.css";
import "./styles/plan.css";

interface Props {
  /** The ones there are. */
  projects: string[];
  /** The one that's showing. */
  current: string | null;
  change: (asked: Promise<void>) => Promise<boolean>;
  onAdded: (project: string) => void;
}

/** What your agent needs to write plans here by itself from now on. */
const forAgent = (guide: string) =>
  `From now on, when you want me to test something, write the test plan as a file for Dogear instead of only saying it. ` +
  `Dogear shows it to me step by step, over the app too. This file says where to save it and how to write it:\n\n${guide}`;

/** Takes a plan you paste, or tells your agent how to save its plans here. */
export function AddPlan({ projects, current, change, onAdded }: Props) {
  const [text, setText] = useState("");
  const [project, setProject] = useState(current ?? projects[0] ?? "");
  const [copied, setCopied] = useState(false);
  const nameOf = useNameOf();

  async function add(event?: FormEvent) {
    event?.preventDefault();
    if (!text.trim() || !project.trim()) return;
    let added = "";
    if (await change(addPlan(project, text).then((plan) => void (added = plan.project)))) onAdded(added);
  }

  function onKey(event: KeyboardEvent) {
    if (event.key === "Enter" && event.ctrlKey && !event.nativeEvent.isComposing) void add();
  }

  return (
    <main className="open add-plan">
      <form className="body" onSubmit={(event) => void add(event)}>
        <h1>Add a test plan</h1>
        <p className="lead">
          Paste the plan your coding agent gave you. Dogear finds its steps, commands and questions.
        </p>
        <textarea
          className="reply"
          autoFocus
          aria-label="The plan"
          placeholder="The plan"
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={onKey}
        />
        <label>
          <span>Project</span>
          {projects.length > 0 ? (
            <select value={project} onChange={(event) => setProject(event.target.value)}>
              {projects.map((it) => (
                <option key={it} value={it}>
                  {nameOf(it)}
                </option>
              ))}
            </select>
          ) : (
            <input value={project} onChange={(event) => setProject(event.target.value)} />
          )}
        </label>
        <div className="actions">
          <button type="submit" className="pixel accent" disabled={!text.trim() || !project.trim()}>
            <span className="caps">Add the plan</span> <kbd aria-hidden="true">Ctrl+Enter</kbd>
          </button>
        </div>
        <section>
          <h2>Or let your agent add it</h2>
          <p>Your agent can save its plans here by itself, and they show up in Dogear. Tell it how once.</p>
          <div className="actions">
            <button
              type="button"
              className="pixel"
              disabled={!project.trim()}
              onClick={() =>
                void change(planGuide(project).then((guide) => copyText(forAgent(guide)))).then(setCopied)
              }
            >
              <CopyDots /> <span className="caps">Copy how for Claude</span>
            </button>
            {copied && <span role="status">Copied. Paste it to Claude.</span>}
          </div>
        </section>
      </form>
    </main>
  );
}
