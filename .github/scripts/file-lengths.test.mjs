import { describe, expect, it } from "vitest";
import { counted, LIMIT, lineCount, tooLong } from "./file-lengths.mjs";

describe("the length of files", () => {
  it("counts code, and not what a tool writes, data or words", () => {
    for (const path of ["src/App.tsx", "src-tauri/src/lib.rs", "a.css", ".github/workflows/build.yml", "x.ps1"]) expect(counted(path), path).toBe(true);
    for (const path of ["src-tauri/Cargo.lock", "package-lock.json", "docs/plan.md", "docs/look.jpg"]) expect(counted(path), path).toBe(false);
  });

  it("counts lines as an editor does", () => {
    expect(["", "one", "one\n", "one\n\nthree"].map(lineCount)).toEqual([0, 1, 1, 3]);
  });

  it("says which files are too long", () => {
    expect(tooLong({ "a.ts": LIMIT, "b.ts": LIMIT + 1 })).toEqual([expect.stringContaining("b.ts has 501 lines")]);
  });
});
