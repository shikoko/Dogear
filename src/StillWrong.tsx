import { CopyDots } from "./dots";
import { WordsBox } from "./WordsBox";

interface Props {
  /** What you said before, to change it. */
  said?: string;
  asks?: string;
  /** For a step of a test plan, whose results are copied together later. */
  saves?: boolean;
  onSend: (text: string) => Promise<void>;
  onCancel: () => void;
}

/** Asks what's still wrong. */
export const StillWrong = ({ said, asks = "What's still wrong?", saves = false, onSend, onCancel }: Props) => (
  <WordsBox said={said} asks={asks} onSend={onSend} onCancel={onCancel}>
    {!saves && <CopyDots />} <span className="caps">{saves ? "Save" : "Copy for Claude again"}</span>
  </WordsBox>
);
