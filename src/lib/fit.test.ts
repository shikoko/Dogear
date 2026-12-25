import { expect, it } from "vitest";
import { heightFor } from "./fit";

it("makes the small box as tall as its step, up to half of the screen", () => {
  expect(heightFor(330.2, 212, 1040)).toBe(331);
  expect(heightFor(900, 212, 1040)).toBe(520);
  expect(heightFor(120, 480, 1040)).toBe(212);
});

it("leaves it alone if the step fits and there isn't much room left over", () => {
  for (const now of [330, 331, 371]) expect(heightFor(331, now, 1040)).toBe(now);
  expect(heightFor(331, 372, 1040)).toBe(331);
  expect(heightFor(120, 212, 1040)).toBe(212);
});

it("gives a note the usual size", () => {
  expect(heightFor(null, 240, 1040)).toBe(212);
  expect(heightFor(null, 211, 1040)).toBe(211);
});
