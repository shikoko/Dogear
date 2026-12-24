import * as api from "./api";

interface Props {
  info: api.Info;
  everyone: boolean;
  folder: string;
  problem: string;
  onChoose: (everyone: boolean, folder: string) => void;
  onInstall: () => void;
  onBack: () => void;
}

/** For whom, and where. */
export function Custom({ info, everyone, folder, problem, onChoose, onInstall, onBack }: Props) {
  const change = async () => {
    const chosen = await api.chooseFolder(folder);
    if (chosen) onChoose(everyone, chosen);
  };
  return (
    <main className="custom">
      <h1>Custom install</h1>
      <h2 id="for">Install for</h2>
      <div className="whom" role="radiogroup" aria-labelledby="for">
        <label>
          <input type="radio" name="for" checked={!everyone} onChange={() => onChoose(false, info.justMeFolder)} />
          <strong>Just me</strong>
          <p>No administrator needed, and updates install quietly.</p>
        </label>
        {info.canInstallForEveryone && (
          <label>
            <input type="radio" name="for" checked={everyone} onChange={() => onChoose(true, info.everyoneFolder)} />
            <strong>Everyone on this PC</strong>
            <p>Windows asks for an administrator, now and for each update.</p>
          </label>
        )}
      </div>
      <h2>Folder</h2>
      <div className="where">
        <span className="path">{folder}</span>
        <button type="button" onClick={() => void change()}>
          Change
        </button>
      </div>
      <p className="problem" role="alert">
        {problem}
      </p>
      <div className="buttons">
        <button type="button" onClick={onBack}>
          Back
        </button>
        <button type="button" className="main" onClick={onInstall}>
          Install
        </button>
      </div>
    </main>
  );
}
