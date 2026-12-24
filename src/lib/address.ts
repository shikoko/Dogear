import { convertFileSrc } from "@tauri-apps/api/core";
import type { Listed } from "../api";
import { inFolder } from "./notes";

/** Where the page can load a note's file from. A new version of Claude's file has a new address. */
export function address(listed: Listed, file: string): string {
  const version = file.startsWith("fix") && listed.fixStamp ? `?v=${listed.fixStamp}` : "";
  return convertFileSrc(inFolder(listed, file)) + version;
}
