/** A project name to suggest for a program: "feast-of-the_forgotten.exe" gives "Feast of the forgotten". */
export function suggestedProject(exe: string): string {
  const words = exe.replace(/\.exe$/i, "").replace(/[-_\s]+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}
