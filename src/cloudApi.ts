// What the settings ask about the cloud copy. The shapes match cloud_page.rs.
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

export interface CopiedProject {
  /** Its folder's name. */
  project: string;
  on: boolean;
  /** Its open notes, and how many bytes they are. */
  notes: number;
  size: number;
}

export interface CloudCopy {
  stage: "off" | "settingUp" | "on" | "deleting";
  /** False for a copy of Dogear that was built without the server. */
  supported: boolean;
  /** What's being done, while it's set up. */
  step: string;
  projects: CopiedProject[];
  used: number;
  most: number;
  /** Notes that don't fit. */
  waiting: number;
  /** Notes that are still being sent. */
  left: number;
  copied: string | null;
  /** Which AI used it last. */
  asked: { by: string; at: string } | null;
  /** It couldn't be reached the last time. */
  offline: boolean;
  problem: string;
}

export const cloudCopy = () => invoke<CloudCopy>("cloud_copy");
/** Cloudflare's page to make a key, with everything filled in. */
export const openCloudflare = () => invoke<void>("open_cloudflare");
export const setUpCloudCopy = (key: string) => invoke<void>("set_up_cloud_copy", { key });
export const turnOffCloudCopy = () => invoke<void>("turn_off_cloud_copy");
export const copyProject = (project: string, on: boolean) => invoke<void>("copy_project", { project, on });
/** What to paste into Claude. */
export const cloudCopyAddress = () => invoke<string>("cloud_copy_address");
export const cloudCopyCode = () => invoke<string>("cloud_copy_code");
/** Claude's page to add a connector. */
export const openConnectors = () => invoke<void>("open_connectors");

export const onCloudCopy = (then: () => void) => listen("cloud", then);
