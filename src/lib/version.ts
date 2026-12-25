import type { Listed, Running } from "../api";

/** The version you were running, in the app's own words. It can look like a number. */
export function versionOf({ place }: Listed["note"]): string {
  const said = place?.version;
  if (typeof said !== "string" && typeof said !== "number") return "";
  return (String(said).trim().split(/\r?\n/)[0] ?? "").trim();
}

/** "v1.10.2" as [1, 10, 2]. Null for anything else than numbers with dots: Dogear doesn't guess what those mean. */
function numbers(version: string): number[] | null {
  const found = /^v?(\d+(?:\.\d+)*)$/i.exec(version.trim());
  return found?.[1] ? found[1].split(".").map(Number) : null;
}

/** Whether one version comes before another. Undefined if that can't be told. */
export function isOlder(version: string, than: string): boolean | undefined {
  if (version.trim().toLowerCase() === than.trim().toLowerCase()) return false;
  const [one, other] = [numbers(version), numbers(than)];
  if (!one || !other) return undefined;
  for (let at = 0; at < Math.max(one.length, other.length); at++) {
    const difference = (one[at] ?? 0) - (other[at] ?? 0);
    if (difference !== 0) return difference < 0;
  }
  return false;
}

/** Whether you're running the version with the fix. Undefined if that isn't known, or can't be told. */
export const running = ({ project, note }: Listed, apps: Running[]) => runningFor(project, note.fixVersion, apps);

/** Whether you're running this version of a project's app, or a newer one. */
export function runningFor(project: string, wanted: string | undefined, apps: Running[]): { versions: string; older: boolean | undefined } {
  const needed = wanted?.trim();
  const yours = apps.filter((it) => it.project === project).map((it) => it.version).filter(Boolean);
  const older = needed ? yours.map((version) => isOlder(version, needed)) : [];
  // One that has it is enough, if several are running.
  const one = older.includes(false) ? false : older.length > 0 && older.every(Boolean) ? true : undefined;
  return { versions: yours.join(" and "), older: one };
}
