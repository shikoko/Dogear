import type { ReactNode } from "react";
import { NumberDots } from "./dots";

interface Props {
  picture: ReactNode;
  name: string;
  className?: string;
  /** The class with its colour. */
  colour?: string;
  count?: number;
  children?: ReactNode;
}

/** One of the panels under the big picture. */
export const Tile = ({ picture, name, className = "", colour = "", count, children }: Props) => (
  <section className={`panel ${className}`}>
    <h2 className={`status ${colour}`}>
      {picture} <span className="caps">{name}</span>
    </h2>
    {count !== undefined && (
      <div className={count > 0 ? `big ${colour}` : "big none"}>
        <NumberDots text={String(count)} size={5} />
      </div>
    )}
    {children}
  </section>
);
