import type { Listed } from "./api";
import { ChangeButton } from "./ChangeButton";
import { addedAfter } from "./lib/added";
import { when } from "./lib/notes";
import { WordsBox } from "./WordsBox";

/** What you're typing: the note's own words, something new, or the addition with this number. */
export type Writing = "words" | "more" | number;

/** For a note you can still change. */
export interface Edit {
  writing: Writing | null;
  onWrite: (what: Writing | null) => void;
  onSave: (text: string) => Promise<void>;
}

interface Props {
  listed: Listed;
  /** How many fixes hadn't done it by then. */
  tries: number;
  edit?: Edit;
}

/** What you added to a note after you made it. */
export const Additions = ({ listed, tries, edit }: Props) =>
  addedAfter(listed.note, tries).map(([at, it]) => (
    <section key={`added ${at}`}>
      <h2>Added {when(it.at)}</h2>
      {edit?.writing === at ? (
        <WordsBox said={it.text} asks="What you added" empty="Remove" onSend={edit.onSave} onCancel={() => edit.onWrite(null)}>
          <span className="caps">Save</span>
        </WordsBox>
      ) : (
        <div className="said">
          <p>{it.text}</p>
          {edit && <ChangeButton what="what you added" onClick={() => edit.onWrite(at)} />}
        </div>
      )}
    </section>
  ));
