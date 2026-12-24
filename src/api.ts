// What the windows ask the app for. The shapes match commands.rs, note_box.rs and settings.rs.
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

export interface AppRule {
  exe: string;
  project: string;
}

export interface Settings {
  shortcut: string;
  seconds: number;
  paused: boolean;
  apps: AppRule[];
}

/** A window of some app. `exe` is the program's file name. */
export interface Target {
  exe: string;
  title: string;
}

export interface Overview {
  settings: Settings;
  folder: string;
  recording: Target | null;
  recordingProblem: string;
  settingsProblem: string;
  shortcutProblem: string;
  secondsRange: [number, number];
}

export interface NoteView {
  number: number;
  exe: string;
  window: string;
  project: string | null;
  picture: string;
  /** A few small pictures from the clip, in order. */
  strip: string[];
  seconds: number;
  problem: string;
}

export const overview = () => invoke<Overview>("overview");
/** The open windows, sorted by app. */
export const openApps = () => invoke<Target[]>("open_apps");
/** What an app looks like now, or in its newest note: null if there's no picture of it yet. */
export const appPicture = (exe: string) => invoke<string | null>("app_picture", { exe });
export const addApp = (exe: string, project: string) => invoke<void>("add_app", { exe, project });
export const removeApp = (exe: string) => invoke<void>("remove_app", { exe });
export const setSeconds = (seconds: number) => invoke<void>("set_seconds", { seconds });
export const setPaused = (paused: boolean) => invoke<void>("set_paused", { paused });
export const setShortcut = (shortcut: string) => invoke<void>("set_shortcut", { shortcut });

export const noteBox = () => invoke<NoteView | null>("note_box");
export const addAndNote = (project: string) => invoke<NoteView | null>("add_and_note", { project });
export const saveNote = (text: string) => invoke<void>("save_note", { text });
export const discardNote = () => invoke<void>("discard_note");

/** The settings, or what's being recorded, changed. */
export const onChanged = (then: () => void) => listen("changed", then);
/** The note box is about to show, for something new. */
export const onNoteBox = (then: () => void) => listen("note-box", then);
