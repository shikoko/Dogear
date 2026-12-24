import { describe, expect, it } from "vitest";
import { type Mark, type Size, closeUp, pathOf } from "./marks";

const SIZE: Size = [1600, 900];
const mark = (from: Mark["from"], to: Mark["to"], shape: Mark["shape"] = "circle"): Mark => ({ shape, from, to });

describe("closeUp", () => {
  const box: Size = [204, 138];

  it("fills the box with the picture when nothing's drawn", () => {
    const at = closeUp([], SIZE, box);
    expect(at.height).toBeCloseTo(138);
    expect(at.left + at.width / 2).toBeCloseTo(102);
  });

  it.each([
    [0.5, 0.5],
    [0.05, 0.05],
    [0.95, 0.95],
  ])("shows a small circle at %s, %s larger, with no gap beside the picture", (x, y) => {
    const at = closeUp([mark([x - 0.04, y - 0.04], [x + 0.04, y + 0.04])], SIZE, box);
    expect(at.height).toBeCloseTo(138 * 2.5);
    expect(at.left).toBeLessThanOrEqual(0);
    expect(at.top).toBeLessThanOrEqual(0);
    expect(at.left + at.width).toBeGreaterThanOrEqual(box[0] - 1e-6);
    expect(at.top + at.height).toBeGreaterThanOrEqual(box[1] - 1e-6);
    const middle = [at.left + x * at.width, at.top + y * at.height];
    expect(middle[0]).toBeGreaterThan(0);
    expect(middle[0]).toBeLessThan(box[0]);
    expect(middle[1]).toBeGreaterThan(0);
    expect(middle[1]).toBeLessThan(box[1]);
  });

  it("copes with a straight line", () => {
    expect(closeUp([mark([0.2, 0.5], [0.4, 0.5], "arrow")], SIZE, box).height).toBeGreaterThan(138);
  });
});

describe("pathOf", () => {
  it("draws the same circle whichever corner you start from", () => {
    expect(pathOf(mark([0.5, 0.5], [0.25, 0.25]), SIZE)).toBe(pathOf(mark([0.25, 0.25], [0.5, 0.5]), SIZE));
  });

  it("gives a short arrow a smaller head", () => {
    const start = (path: string) => Number(/M\S+ \S+L\S+ \S+M(\S+)/.exec(path)?.[1]);
    expect(start(pathOf(mark([0, 0.5], [0.5, 0.5], "arrow"), SIZE))).toBeCloseTo(800 - 70 * Math.cos(0.6));
    expect(start(pathOf(mark([0, 0.5], [0.05, 0.5], "arrow"), SIZE))).toBeCloseTo(80 - 48 * Math.cos(0.6));
  });
});
