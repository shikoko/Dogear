import { describe, expect, it } from "vitest";
import type { Fixed, Listed, Moved, Status } from "../api";
import { byTries, calendar, inWords, lately, median, parts, perDay, records, tookOf, waitsOf } from "./statistics";

/** Friday 25 December 2026, in the afternoon, wherever this runs. */
const NOW = new Date(2026, 11, 25, 15);
const MINUTE = 60_000;
const ago = (days: number, minutes = 0) => new Date(new Date(2026, 11, 25 - days, 12).getTime() - minutes * MINUTE).toISOString();

const fixed = (days: number, took = 60, tries = 1, moved: Moved[] = []): Fixed => ({
  project: "Lantern",
  at: ago(days, took),
  fixedAt: ago(days),
  tries,
  moved,
});

describe("what got fixed", () => {
  it("counts whole days, with today as one of them", () => {
    const all = [fixed(0), fixed(6), fixed(7), fixed(400)];
    expect(lately(all, 7, NOW)).toEqual(all.slice(0, 2));
    expect(lately(all, 30, NOW)).toEqual(all.slice(0, 3));
    expect(lately(all, null, NOW)).toEqual(all);
  });

  it("says how many a day, from the first one on", () => {
    expect(perDay([fixed(0), fixed(0), fixed(1)], 30, NOW)).toBe(1.5);
    expect(perDay([fixed(0), fixed(0)], 30, NOW)).toBe(2);
    expect(perDay([fixed(9), fixed(0)], null, NOW)).toBe(0.2);
  });

  it("finds the time that half of them took less than", () => {
    expect(median([])).toBeNull();
    expect(median([5, 1, 3])).toBe(3);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(tookOf(fixed(3, 90))).toBe(90 * MINUTE);
  });

  it("counts four tries and more together", () => {
    expect(byTries([1, 1, 2, 4, 9].map((tries) => fixed(0, 60, tries)))).toEqual([2, 1, 0, 2]);
  });

  it("says a time in its two longest parts", () => {
    expect([0, 1, 60, 100, 1440, 3000, 2880].map((minutes) => inWords(minutes * MINUTE))).toEqual([
      "1 min",
      "1 min",
      "1 h",
      "1 h 40 min",
      "1 day",
      "2 days 2 h",
      "2 days",
    ]);
    expect(parts(100 * MINUTE)).toEqual([[1, "h"], [40, "min"]]);
  });
});

describe("where the time goes", () => {
  const moves = (...all: [Status, number][]): Moved[] => all.map(([to, minutes]) => ({ to, at: ago(0, -minutes) }));

  it("adds up every try", () => {
    const all = moves(["claude", 0], ["check", 10], ["claude", 15], ["check", 35], ["fixed", 36]);
    expect(waitsOf(fixed(0, 0, 2, all))).toEqual({ claude: 30 * MINUTE, check: 6 * MINUTE });
  });

  it("leaves out a note that Dogear didn't see all of", () => {
    expect(waitsOf(fixed(0))).toBeNull();
    expect(waitsOf(fixed(0, 0, 1, moves(["check", 0], ["fixed", 5])))).toBeNull();
    expect(waitsOf(fixed(0, 0, 1, moves(["claude", 0], ["fixed", 5])))).toBeNull();
  });
});

describe("the calendar", () => {
  it("has whole weeks from Monday, and ends today", () => {
    const weeks = calendar([fixed(0), fixed(0), fixed(4)], 2, NOW);
    expect(weeks.map((week) => week.length)).toEqual([7, 5]);
    expect(weeks[0]?.[0]?.date).toEqual(new Date(2026, 11, 14));
    expect(weeks[1]?.map((day) => day.fixed)).toEqual([1, 0, 0, 0, 2]);
  });

  it("is dark for one, bright for the best day, and off for none", () => {
    const many = (days: number, count: number) => Array.from({ length: count }, () => fixed(days));
    const levels = (all: Fixed[]) => calendar(all, 1, NOW)[0]?.map((day) => day.level);
    expect(levels([...many(4, 1), ...many(3, 3), ...many(2, 9), ...many(0, 20)])).toEqual([1, 2, 3, 0, 4]);
    expect(levels(many(0, 1))).toEqual([0, 0, 0, 0, 4]);
    expect(levels([])).toEqual([0, 0, 0, 0, 0]);
  });
});

describe("the records", () => {
  const [quick, slow] = [fixed(1, 5), fixed(2, 500, 3)];
  const note = { note: { at: quick.at, text: "Bench" } } as Listed;

  it("has the quickest one, and the one with the most tries", () => {
    expect(records([slow, quick], [note])).toEqual([
      { name: "Quickest: 5 min", fixed: quick, note },
      { name: "Most tries: 3", fixed: slow, note: undefined },
    ]);
  });

  it("doesn't call one try a record", () => {
    expect(records([quick], []).map((it) => it.name)).toEqual(["Quickest: 5 min"]);
    expect(records([], [])).toEqual([]);
  });
});
