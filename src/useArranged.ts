import { useState } from "react";
import { type By, type Sort, SORTS, type Wanted } from "./lib/arrange";

/** Where the browser keeps it, so that the list is the same the next time Dogear opens. */
const KEPT = { by: "by", sort: "sort" };

export interface Arranged {
  by: By;
  sort: Sort;
  onBy: (by: By) => void;
  onSort: (sort: Sort) => void;
  /** Not kept: after a while, you'd wonder where your notes are. */
  wanted: Wanted;
  onWanted: (wanted: Wanted) => void;
}

/** How the notes are listed: in which groups, in which order, and which ones. */
export function useArranged(): Arranged {
  const [by, setBy] = useState(() => localStorage.getItem(KEPT.by) ?? "status");
  const [sort, setSort] = useState(() => SORTS.find((it) => it.sort === localStorage.getItem(KEPT.sort))?.sort ?? "newest");
  const [wanted, onWanted] = useState<Wanted>({});
  function onBy(by: By) {
    setBy(by);
    localStorage.setItem(KEPT.by, by);
  }
  function onSort(sort: Sort) {
    setSort(sort);
    localStorage.setItem(KEPT.sort, sort);
  }
  return { by, sort, onBy, onSort, wanted, onWanted };
}
