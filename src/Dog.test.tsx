import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Dog, DogByTick } from "./Dog";
import type { Mood } from "./dogPictures";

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

describe("beside the tick", () => {
  const dog = (draws: boolean) => {
    const { container } = render(<DogByTick draws={draws} />);
    return { now: () => container.innerHTML, up: () => container.querySelector<HTMLElement>(".by-tick")?.style.getPropertyValue("--up") };
  };
  const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

  it("watches the tick, hops, and then wags its tail like any happy dog", () => {
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    const { now, up } = dog(true);
    const first = now();
    wait(1100);
    expect(now()).not.toBe(first);
    expect(up()).toBe("0");
    wait(250);
    expect(Number(up())).toBeGreaterThan(0);
    wait(3000);
    expect(up()).toBe("0");
    const seen = new Set<string>();
    for (let tenth = 0; tenth < 100; tenth++) {
      seen.add(now());
      wait(100);
    }
    expect(seen.size).toBe(2);
    expect(seen).not.toContain(first);
  });

  it("is happy at once if the tick was there already, or if nothing should move", () => {
    const focus = vi.spyOn(document, "hasFocus").mockReturnValue(true);
    const happy = dog(false).now();
    cleanup();
    focus.mockReturnValue(false);
    const { now } = dog(true);
    expect(now()).toBe(happy);
    wait(5000);
    expect(now()).toBe(happy);
  });
});
