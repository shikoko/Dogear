import { type FocusEvent, useState } from "react";
import type { Listed } from "./api";
import { Chip } from "./Chip";
import { FunnelDots, SortDots } from "./dots";
import { Filters } from "./Filters";
import { SORTS, switched, type Wanted, without } from "./lib/arrange";
import { type Field, helps, isLabel } from "./lib/facts";
import { kindOf, valuesOf } from "./lib/labels";
import type { Arranged } from "./useArranged";
import "./styles/arrange.css";
import "./styles/pixel-button.css";

interface Props {
  /** The notes there would be without a filter. */
  notes: Listed[];
  fields: Field[];
  arranged: Arranged;
  /** What the groups are by. Nothing for the status. */
  by: Field | undefined;
  /** What you look for, as far as there is any. */
  wanted: Wanted;
}

/** Where they stand, which every note says. */
const STATUS = { key: "status", name: "Status" };

/** The two buttons over the notes: which ones to show, and in which groups and order. */
export function Arrange({ notes, fields, by, arranged, wanted }: Props) {
  const [open, setOpen] = useState<"filter" | "by" | null>(null);
  const { sort, onBy, onSort, onWanted } = arranged;
  const chosen = by ?? STATUS;
  const groups = [STATUS, ...fields.filter((it) => it === by || isLabel(it) || (!it.more && helps(it, notes)))];
  const looking = fields.flatMap((field) =>
    valuesOf(notes, field.of)
      .filter((it) => wanted[field.key]?.includes(it.key))
      .map((value) => ({ field, value })),
  );

  function choose(then: () => void) {
    then();
    setOpen(null);
  }

  function onLeave(event: FocusEvent<HTMLElement>) {
    if (open === "by" && !event.currentTarget.contains(event.relatedTarget)) setOpen(null);
  }

  return (
    <div className="arrange" onBlur={onLeave} onKeyDown={(event) => event.key === "Escape" && setOpen(null)}>
      <div className="tools">
        <button type="button" className="pixel" aria-expanded={open === "filter"} onClick={() => setOpen(open === "filter" ? null : "filter")}>
          <FunnelDots />
          <span className="caps">Filter</span>
        </button>
        <button
          type="button"
          className="pixel"
          title="Choose the groups and the order"
          aria-expanded={open === "by"}
          onClick={() => setOpen(open === "by" ? null : "by")}
        >
          <SortDots />
          <span className="caps">By {chosen.name}</span>
        </button>
      </div>
      {open === "filter" && <Filters notes={notes} fields={fields} wanted={wanted} onWanted={onWanted} />}
      {open === "by" && (
        <div className="menu">
          <div role="group" aria-label="Groups">
            {groups.map((it) => (
              <button type="button" key={it.key} aria-pressed={it === chosen} onClick={() => choose(() => onBy(it.key))}>
                {it.name}
              </button>
            ))}
          </div>
          <div role="group" aria-label="Order">
            {SORTS.map((it) => (
              <button type="button" key={it.sort} aria-pressed={it.sort === sort} onClick={() => choose(() => onSort(it.sort))}>
                {it.name}
              </button>
            ))}
          </div>
        </div>
      )}
      {open !== "filter" && looking.length > 0 && (
        <div className="chips">
          {looking.map(({ field, value }) => (
            <Chip
              key={`${field.key}/${value.key}`}
              words={value.words || without(field)}
              kind={field.key === "kind" && value.notes[0] ? kindOf(value.notes[0].note) : undefined}
              on
              letsGo
              onClick={() => onWanted(switched(wanted, field.key, value.key))}
            />
          ))}
        </div>
      )}
    </div>
  );
}
