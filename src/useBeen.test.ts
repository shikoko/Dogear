import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it } from "vitest";
import { plan, step } from "./testPlan";
import { useBeen } from "./useBeen";

beforeEach(() => localStorage.clear());
afterEach(cleanup);

const PLACES = [1, 3, 5];
const at = (shown = plan(), on = step("Walk")) => renderHook(() => useBeen(shown, on)).result;
const seen = (been: { current: ReturnType<typeof useBeen> }) => PLACES.filter((key) => been.current.has(key));

it("remembers where you've been, in both windows and after the box was closed", () => {
  const [box, notebook] = [at(), at()];
  act(() => box.current.add(1, PLACES));
  act(() => box.current.add(1, PLACES));
  act(() => box.current.add(3, PLACES));
  for (const been of [box, notebook, at()]) expect(seen(been)).toEqual([1, 3]);
});

it("starts anew once you've been everywhere", () => {
  const been = at();
  for (const key of PLACES) act(() => been.current.add(key, PLACES));
  expect(seen(been)).toEqual(PLACES);
  act(() => been.current.add(1, PLACES));
  expect(seen(been)).toEqual([1]);
});

it("is as new at another step, in another version, and when you test it again", () => {
  const been = at();
  act(() => been.current.add(1, PLACES));
  expect(seen(at(plan(), step("Look")))).toEqual([]);
  expect(seen(at(plan({ version: "9.9" })))).toEqual([]);
  expect(seen(at(plan(), step("Walk", { again: "The lamps moved" })))).toEqual([]);
  expect(seen(at())).toEqual([1]);
});
