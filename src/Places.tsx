import { ThereButton } from "./ThereButton";
import type { Numbers } from "./useNumbers";
import "./styles/places.css";

interface Props {
  /** The number of the first one, in the small box, and how many there are. */
  from: number;
  count: number;
  numbers: Numbers;
}

/** Where to go for a line of a step. T does it for the next one, wherever that is in the step. */
export function Places({ from, count, numbers }: Props) {
  const all = Array.from({ length: count }, (_, index) => from + index);
  const problems = new Set(all.map(numbers.why).filter(Boolean));
  return (
    <>
      <div className="places">
        {all.map((key) => {
          const way = numbers.way(key);
          return way && <ThereButton key={key} way={way} went={numbers.went(key)} isT={key === numbers.next} onClick={() => numbers.press(key)} />;
        })}
      </div>
      {[...problems].map((why) => (
        <p className="why-not" role="alert" key={why}>
          {why}
        </p>
      ))}
    </>
  );
}
