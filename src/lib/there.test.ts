import { expect, it } from "vitest";
import type { Listed, Running } from "../api";
import { wayThere } from "./there";

const made = (place?: object) => ({ project: "Lantern", note: { place } }) as Listed;
const app = (takesYouThere: boolean, project = "Lantern"): Running => ({ project, version: "", takesYouThere });
const spot = { goThere: " go 1 2 3 ", position: { x: 1, y: 2, z: 3 } };

it("asks an app that can take you there, and copies its command for one that can't", () => {
  expect(wayThere(made(spot), [app(true)])).toEqual({ goes: true, command: "go 1 2 3" });
  expect(wayThere(made(spot), [app(false)])).toEqual({ goes: false, command: "go 1 2 3" });
  // An editor and its game, of the same project.
  expect(wayThere(made(spot), [app(false), app(true)])?.goes).toBe(true);
});

it("promises nothing that no running app said it can do", () => {
  expect(wayThere(made(spot), [])?.goes).toBe(false);
  expect(wayThere(made(spot), [app(true, "Garden")])?.goes).toBe(false);
});

it("needs to know where it was", () => {
  const position = { position: { x: 1, y: 2, z: 3 } };
  expect(wayThere(made(position), [app(true)])).toEqual({ goes: true, command: "" });
  for (const apps of [[], [app(false)]]) expect(wayThere(made(position), apps)).toBeNull();
  for (const place of [undefined, {}, { level: "Town" }, { goThere: 7 }]) expect(wayThere(made(place), [app(true)])).toBeNull();
});

it("never copies more than one line, or what can't be seen", () => {
  for (const goThere of ["go 1\nquit", "go 1\u202e2"]) expect(wayThere(made({ goThere }), [app(false)])).toBeNull();
});
