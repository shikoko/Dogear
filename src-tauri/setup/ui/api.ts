// What the setup's window asks its program for (setup/src/main.rs).
import { invoke } from "@tauri-apps/api/core";

export interface Installed {
  folder: string;
  version: string | null;
  everyone: boolean;
}

export interface Info {
  version: string;
  justMeFolder: string;
  everyoneFolder: string;
  canInstallForEveryone: boolean;
  /** The Dogear that's installed already: it's updated where it is. */
  installed: Installed | null;
  /** Dogear itself started this, to be updated. */
  update: boolean;
  uninstall: boolean;
  /** Where the notes are, if there are any. */
  notes: string | null;
  size: number;
}

/** `problem` is "admin" when only an administrator can write there, or says what's wrong. */
export interface FolderCheck {
  ok: boolean;
  problem: string | null;
}

export const info = () => invoke<Info>("info");
export const checkFolder = (folder: string, everyone: boolean) => invoke<FolderCheck>("check_folder", { folder, everyone });
export const chooseFolder = (current: string) => invoke<string | null>("choose_folder", { current });
export const running = () => invoke<boolean>("running");
export const install = (folder: string, everyone: boolean) => invoke<void>("install", { folder, everyone });
export const update = () => invoke<void>("update");
export const uninstall = () => invoke<void>("uninstall");
export const open = (folder: string, shortcut: boolean) => invoke<void>("open", { folder, shortcut });
export const addShortcut = (folder: string) => invoke<void>("add_shortcut", { folder });
export const showNotes = () => invoke<void>("show_notes");
