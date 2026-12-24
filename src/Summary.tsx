import { useState } from "react";
import * as api from "./api";
import { CopyDots, CrossDots, TickDots } from "./dots";
import { count, sentBack } from "./lib/checking";
import { copyText } from "./lib/clipboard";
import { forClaude, keyOf } from "./lib/notes";
import { Thumbnail } from "./Thumbnail";
import { useNameOf } from "./useNameOf";
import "./styles/pixel-button.css";
import "./styles/summary.css";

interface Props {
  /** The notes you answered in this round. */
  notes: api.Listed[];
  change: (asked: Promise<void>) => Promise<boolean>;
  onOpen: (listed: api.Listed) => void;
  onBack: () => void;
}

/** The end of a round of checking: what you answered, and what to do next. */
export function Summary({ notes, change, onOpen, onBack }: Props) {
  const [copied, setCopied] = useState("");
  const nameOf = useNameOf();
  const wrong = notes.filter(sentBack);
  const projects = [...new Set(wrong.map((it) => it.project))].sort();

  async function copy(project: string) {
    const together = wrong.filter((it) => it.project === project);
    const worked = await change(copyText(forClaude(together)));
    const them = together.length === 1 ? "it" : "them";
    setCopied(worked ? `Copied. Paste ${them} to Claude.` : "");
  }

  return (
    <>
      <header className="branch">
        <b>All checked</b>
        <small>Open one to change your answer.</small>
      </header>
      <div className="body summary">
        <h1>{count(notes)}</h1>
        <ul>
          {notes.map((listed) => {
            const back = sentBack(listed);
            return (
              <li key={keyOf(listed)}>
                <button type="button" className="card" onClick={() => onOpen(listed)}>
                  <Thumbnail listed={listed} />
                  <span className="words">
                    <strong>{listed.note.text}</strong>
                    {back && <span className="said">{listed.note.stillWrong?.at(-1)?.text}</span>}
                    <span className={back ? "status answer-wrong" : "status status-fixed"}>
                      {back ? <CrossDots /> : <TickDots />}
                      <span className="caps">{back ? "Still wrong" : "Fixed"}</span>
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      <div className="answer">
        <div className="actions">
          {projects.map((project) => (
            <button type="button" className="pixel accent" key={project} onClick={() => void copy(project)}>
              <CopyDots />
              <span className="caps">
                Copy {wrong.filter((it) => it.project === project).length} still wrong{" "}
                {projects.length > 1 ? `from ${nameOf(project)}` : "for Claude"}
              </span>
            </button>
          ))}
          <button type="button" className={wrong.length > 0 ? "pixel" : "pixel accent"} onClick={onBack}>
            <span className="caps">Back to the notes</span>
          </button>
          {copied && <span role="status">{copied}</span>}
        </div>
      </div>
    </>
  );
}
