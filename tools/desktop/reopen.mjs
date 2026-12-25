// The part of the test where Dogear is started again, and has to open where its window was.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";

/**
 * Moves Dogear's window, starts it again with `restart`, and checks that the window is where it was. Then the same,
 * maximized. `elsewhere` puts another window in front, which is when Dogear keeps where it is.
 */
export async function opensWhereItWas({ notes, place, elsewhere, restart, until }) {
  const file = join(notes, ".window.json");
  const kept = () => JSON.parse(readFileSync(file, "utf8"));
  const at = "70,50,870,550";
  for (const [move, maximized] of [[["-To", at], false], [["-Maximize"], true]]) {
    const before = place(...move);
    rmSync(file, { force: true });
    elsewhere();
    await until("Keeping where the window is", () => existsSync(file));
    if (kept().window.join() !== at || kept().maximized !== maximized) throw new Error(`At ${before}, it kept ${JSON.stringify(kept())}`);
    await restart();
    const after = place();
    if (after !== before) throw new Error(`It was at ${before}, and opened at ${after}`);
  }
}

/** Ends the Dogear that was built for this test, and not your own. */
export function end(binary) {
  const script = `$mine = { Get-Process | Where-Object Path -eq '${binary}' }
    & $mine | Stop-Process -Force -ErrorAction SilentlyContinue
    foreach ($try in 1..40) { if (-not (& $mine)) { exit 0 }; Start-Sleep -Milliseconds 500 }
    exit 1`;
  execFileSync("powershell", ["-NoProfile", "-Command", script], { stdio: "inherit" });
}
