import * as api from "./api";
import { PlanShortcut } from "./PlanShortcut";
import { Shortcuts } from "./Shortcuts";
import { Talking } from "./Talking";

interface Props {
  now: api.Overview;
  change: (asked: Promise<void>) => Promise<boolean>;
}

/** The shortcuts, how long a video is, where the notes are, and talking instead of typing. */
export function MakingNotes({ now, change }: Props) {
  const { settings, folder, secondsRange } = now;
  const [shortest, longest] = secondsRange;
  return (
    <div className="cards">
      <Shortcuts settings={settings} change={change} />
      <PlanShortcut shortcut={settings.planShortcut} change={change} />
      <label className="choice">
        <span>Length of a video</span>
        <select value={settings.seconds} onChange={(event) => void change(api.setSeconds(Number(event.target.value)))}>
          {lengths(shortest, longest, settings.seconds).map((seconds) => (
            <option key={seconds} value={seconds}>
              {seconds} seconds
            </option>
          ))}
        </select>
      </label>
      <div className="choice">
        <span>Notes are saved in</span>
        <strong className="folder">{folder}</strong>
      </div>
      <Talking names={settings.spokenNames} change={change} />
    </div>
  );
}

/** The lengths to choose from, with the one that's set, which can be any if it was typed into the file. */
function lengths(shortest: number, longest: number, set: number): number[] {
  const usual = [3, 5, 10, 15, 20, 30].filter((seconds) => seconds >= shortest && seconds <= longest);
  return [...new Set([...usual, set])].sort((a, b) => a - b);
}
