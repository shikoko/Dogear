import type { ReactNode } from "react";
import "./styles/switch.css";

interface Props<Choice> {
  /** What it's for. */
  label: string;
  choices: { is: Choice; name: string; picture?: ReactNode }[];
  chosen: Choice;
  onChoose: (choice: Choice) => void;
}

/** A few things to choose from, side by side. */
export const Switch = <Choice,>({ label, choices, chosen, onChoose }: Props<Choice>) => (
  <div className="switch" role="group" aria-label={label}>
    {choices.map(({ is, name, picture }) => (
      <button type="button" key={name} aria-pressed={is === chosen} onClick={() => onChoose(is)}>
        {picture} <span>{name}</span>
      </button>
    ))}
  </div>
);
