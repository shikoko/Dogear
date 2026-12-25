import { expect, it } from "vitest";
import type { Listed, Status } from "../api";
import { fitting, grouped, groupsBy, type Sort, stillThere, switched } from "./arrange";
import { fieldsOf, framesOf, helps } from "./facts";
import { partsOf } from "./labels";

type Note = Listed["note"];
const note = (id: string, rest: Partial<Note> = {}) =>
  ({ project: "Town", id, note: { status: "claude", at: `2026-12-24T10:0${id}:00Z`, ...rest } }) as unknown as Listed;

const NOTES = [
  note("1", { kind: "look", part: "Lamps", place: { area: "Harbour", version: "0.4.9" } }),
  note("2", { kind: "speed", part: "lamp", place: { area: "Harbour", version: "0.4.9" }, stillWrong: [{ fix: "", text: "" }] }),
  note("3", { kind: "look", part: "Bag", place: { area: "Old well", version: "0.4.10" } }),
  note("4", { status: "new" as Status, place: { area: "Old well", version: "0.4.10" } }),
];
const fields = fieldsOf(NOTES);
const field = (key: string, notes = NOTES) => {
  const found = fieldsOf(notes).find((it) => it.key === key);
  if (!found) throw new Error(`There's no ${key}`);
  return found;
};
const groups = (by: string, sort: Sort = "newest") =>
  grouped(NOTES, groupsBy(by, fields, NOTES), sort).map((group) => `${group.name}: ${group.notes.map((it) => it.id).join(" ")}`);

it("puts notes in groups by where they stand, or by anything they have", () => {
  expect(groups("status")).toEqual(["With Claude: 3 2 1", "New: 4"]);
  expect(groups("kind")).toEqual(["Look: 3 1", "Speed: 2", "No label yet: 4"]);
  // The same part, written in two ways.
  expect(groups("part")).toEqual(["lamp: 2 1", "Bag: 3", "No label yet: 4"].map((it) => it.replace("lamp", "Lamp")));
  expect(groups("area", "oldest")).toEqual(["Harbour: 1 2", "Old well: 3 4"]);
  // The newest version comes first, and not the one that looks largest as a word.
  expect(groups("version")).toEqual(["0.4.10: 4 3", "0.4.9: 2 1"]);
  // None of them says it, or there's no such thing any more.
  for (const gone of ["weather", "gone"]) expect(groups(gone)).toEqual(groups("status"));
});

it("puts what took the most tries first", () => {
  expect(groups("status", "tries")).toEqual(["With Claude: 2 3 1", "New: 4"]);
});

it("shows the notes that have any of the kinds, and also the place", () => {
  const ids = (wanted: Record<string, string[]>) => fitting(NOTES, wanted, fields).map((it) => it.id);
  let wanted = switched({}, "kind", "look");
  expect(ids(wanted)).toEqual(["1", "3"]);
  wanted = switched(wanted, "kind", "speed");
  expect(ids(wanted)).toEqual(["1", "2", "3"]);
  wanted = switched(wanted, "area", "harbour");
  expect(ids(wanted)).toEqual(["1", "2"]);
  expect(fitting(NOTES, wanted, fields, field("area")).map((it) => it.id)).toEqual(["1", "2", "3"]);
  expect(switched(switched(wanted, "kind", "look"), "kind", "speed")).toEqual({ area: ["harbour"] });
  expect(ids({ part: [""] })).toEqual(["4"]);
});

it("doesn't look for what's gone", () => {
  expect(stillThere({ part: ["well", "bag"], kind: ["crash"] }, fields, NOTES)).toEqual({ part: ["bag"] });
});

it("lists the parts, the most common first", () => {
  expect(partsOf([...NOTES, note("5", { part: "Lamps" })])).toEqual(["Lamps", "Bag"]);
});

const said = (key: string, ...values: unknown[]) => values.map((value, at) => note(String(at), { place: { [key]: value } }));

it("uses whatever an app says, if it tells notes apart", () => {
  const holding = said("heldItem", "Lantern", { name: "umbrella" }, "umbrella (wet)", "Lantern", "A long story about how you found it on the beach");
  const held = field("heldItem", holding);
  expect([held.name, held.more, ...holding.map((it) => held.of(it.note))]).toEqual(["Held item", true, "Lantern", "Umbrella", "Umbrella", "Lantern", ""]);
  expect(helps(held, holding)).toBe(true);
  expect(helps(held, said("heldItem", "Lantern", "Lantern"))).toBe(false);
  expect(helps(held, said("heldItem", "Lantern", "Umbrella", "Bag"))).toBe(false);
  expect(fieldsOf(said("goThere", "go 1 2 3")).some((it) => it.key === "goThere")).toBe(false);
});

it("knows the part of the day", () => {
  const times = said("timeOfDay", "5:59", "06:00", "13:15", "18:40", "23:00", "25:00", "late", 7);
  const words = times.map((it) => field("timeOfDay", times).of(it.note));
  expect(words).toEqual(["Night", "Morning", "Afternoon", "Evening", "Night", "", "", ""]);
});

it("only offers the level by itself if there's no place in it", () => {
  expect(field("level", said("level", "Town")).more).toBeUndefined();
  expect(field("level", NOTES).more).toBe(true);
});

it("says when the app was slow", () => {
  const frames = (place: Record<string, unknown>) => framesOf(note("1", { place }).note);
  expect(frames({ framesPerSecond: 61.7 })).toEqual({ slow: false, words: "62 a second" });
  expect(frames({ framesPerSecond: 19 })).toEqual({ slow: true, words: "19 a second" });
  // It's fast again by the time you press the shortcut.
  expect(frames({ framesPerSecond: 138, longestFrameMs: 830 })).toEqual({ slow: true, words: "Stood still for 0.8 s" });
  expect(frames({ framesPerSecond: 60, longestFrameMs: 21 })?.slow).toBe(false);
  expect(frames({ stuckSeconds: 6.79 })?.words).toBe("Stood still for 6.8 s");
  expect(frames({ framesPerSecond: "fast" })).toBeNull();
});
