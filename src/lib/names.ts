const letters = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** A project name to suggest for a program: "feast-of-the_forgotten.exe" gives "Feast of the forgotten", or the project
    in `known` that's called the same. Unreal ends a finished game's program with "-Win64-Shipping". */
export function suggestedProject(exe: string, known: string[] = []): string {
  const program = letters(exe.replace(/\.exe$/i, "").replace(/-Win(64|32|Arm64)(-\w+)?$/i, ""));
  const same = known.find((name) => program && letters(name) === program);
  if (same) return same;
  const words = exe.replace(/\.exe$/i, "").replace(/[-_\s]+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** "FeastOfTheForgotten" as a person would write it: "Feast of the Forgotten". */
export function inWords(name: string): string {
  if (/\s/.test(name)) return name;
  const [first = "", ...others] = name.replace(/(\p{Ll}|\p{N})(\p{Lu})/gu, "$1 $2").replace(/_+/g, " ").split(" ");
  return [first, ...others.map((word) => (/^(A|An|And|For|In|Of|On|Or|The|To)$/.test(word) ? word.toLowerCase() : word))].join(" ");
}
