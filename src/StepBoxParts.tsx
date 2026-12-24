import type { Listed } from "./api";
import { PartDots } from "./dots";
import { capital } from "./lib/plans";
import { MenuPath } from "./MenuPath";
import type { Step } from "./planApi";
import { Words } from "./Words";

interface Props {
  step: Step;
  checks: Listed | null;
  /** The note's picture, if it isn't in the box already. */
  picture: string;
}

/** What a step takes, in the small box: the menu, what you should see, and your note. */
export function StepBoxParts({ step, checks, picture }: Props) {
  return (
    <>
      {step.menu.length > 0 && (
        <div className="part">
          <PartDots kind="menu" small />
          <MenuPath menu={step.menu} />
        </div>
      )}
      {step.see.length > 0 && (
        <div className="part">
          <PartDots kind="see" small />
          <div>
            {step.see.map((words, index) => (
              <p key={index}>
                <Words text={capital(words)} />
              </p>
            ))}
          </div>
        </div>
      )}
      {checks && (
        <div className="yours">
          {picture && <img src={picture} alt="The window when you made this note" />}
          <p>
            <span>{checks.note.text}</span>
            {picture && checks.note.fix && <small>{checks.note.fix}</small>}
          </p>
        </div>
      )}
    </>
  );
}
