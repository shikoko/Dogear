import { Fragment, type ReactNode } from "react";
import { countOf, isNeeded, type Twig, type Way } from "./lib/ways";
import type { Plan, Step } from "./planApi";
import "./styles/ways.css";

interface Props {
  plan: Plan;
  twigs: Twig[];
  row: (step: Step) => ReactNode;
}

/** Steps in the list. Under one that asks something are the ones for each answer. */
export const Twigs = ({ plan, twigs, row }: Props) =>
  twigs.map(({ step, ways }) => (
    <Fragment key={step.key}>
      {row(step)}
      {ways.length > 0 && (
        <div className="ways">
          {ways.map((way) => (
            <OneWay key={`${way.asked} ${way.yes}`} plan={plan} way={way} row={row} />
          ))}
        </div>
      )}
    </Fragment>
  ));

/** Once you've answered, the way you're not going takes one line. */
function OneWay({ plan, way, row }: Omit<Props, "twigs"> & { way: Way }) {
  const [first] = way.twigs;
  const needed = first && isNeeded(plan, first.step);
  const count = countOf(way);
  return (
    <div className={needed === undefined ? "way maybe" : needed ? "way on" : "way off"}>
      <h3>
        <span>If {way.yes ? "yes" : "no"}</span>
        {needed === false && <small>{count === 1 ? "1 step" : `${count} steps`}, not needed</small>}
        {needed !== false && way.asks && <small title={way.asks}>{way.asks}</small>}
      </h3>
      {needed !== false && <Twigs plan={plan} twigs={way.twigs} row={row} />}
    </div>
  );
}
