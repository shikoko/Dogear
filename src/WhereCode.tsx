import { FolderDots } from "./dots";
import { chooseFolder, keepFolder } from "./runApi";
import { useNameOf } from "./useNameOf";
import "./styles/pixel-button.css";
import "./styles/run.css";

interface Props {
  project: string;
  /** What the running app says. Empty if it says nothing. */
  suggested: string;
  change: (asked: Promise<void>) => Promise<boolean>;
}

/** Asks once where the project's code is. Only you can say it: a plan can't. */
export function WhereCode({ project, suggested, change }: Props) {
  const name = useNameOf()(project);
  const choose = () => void change(chooseFolder(project));
  return (
    <div className="where-code">
      <h3>Where is {name}&apos;s code?</h3>
      <p>Commands run in that folder. Dogear asks once, and only you can change it.</p>
      {suggested && (
        <div className="path">
          <FolderDots /> <span>{suggested}</span> <small>The app says so</small>
        </div>
      )}
      <div className="actions">
        {suggested && (
          <button type="button" className="pixel accent" onClick={() => void change(keepFolder(project, suggested))}>
            <span className="caps">Use this folder</span>
          </button>
        )}
        <button type="button" className={suggested ? "pixel" : "pixel accent"} onClick={choose}>
          <span className="caps">{suggested ? "Choose another" : "Choose the folder"}</span>
        </button>
      </div>
    </div>
  );
}
