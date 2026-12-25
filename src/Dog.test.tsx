import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Dog, type Mood } from "./Dog";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** How many different pictures it shows in ten seconds. */
function pictures(mood: Mood) {
  const { container } = render(<Dog mood={mood} />);
  const seen = new Set<string>();
  for (let tenth = 0; tenth < 100; tenth++) {
    seen.add(container.innerHTML);
    act(() => void vi.advanceTimersByTime(100));
  }
  return seen.size;
}

it("moves in the window you're using", () => {
  vi.spyOn(document, "hasFocus").mockReturnValue(true);
  expect(pictures("asleep")).toBe(4);
  expect(pictures("waiting")).toBe(2);
  expect(pictures("awake")).toBe(1);
});

it("keeps still behind another window, or if you want nothing to move", () => {
  const focus = vi.spyOn(document, "hasFocus").mockReturnValue(false);
  expect(pictures("asleep")).toBe(1);
  focus.mockReturnValue(true);
  vi.spyOn(window, "matchMedia").mockReturnValue({ matches: true } as MediaQueryList);
  expect(pictures("happy")).toBe(1);
});
