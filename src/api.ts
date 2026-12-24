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
  /** The clip is saved too, not only the picture. */
  video: boolean;
  /** What switches between an image and a video. */
  shortcut: string;
  picture: string;
  /** A few small pictures from the clip, in order. */
  strip: string[];
  seconds: number;
  problem: string;
}

export type Status = "new" | "claude" | "check" | "fixed";

/** A fix that didn't do it, and what you said about it. */
export interface Again {
  fix: string;
  fixBranch?: string;
  fixSteps?: string[];
  fixPicture?: string;
  fixVideo?: string;
  text: string;
}

/** A note, and where it is. `unreadable` says why, if its file can't be read. */
export interface Listed {
  project: string;
  id: string;
  folder: string;
  unreadable: string;
  /** Changes with Claude's pictures and videos. */
  fixStamp?: number;
  note: {
    text: string;
    status: Status;
    fix: string;
    /** The git branch the fix is on. */
    fixBranch?: string;
    /** What to do before the fix shows, in order. */
    fixSteps?: string[];
    /** Claude's picture of it fixed. */
    fixPicture?: string;
    /** Claude's video of it fixed. */
    fixVideo?: string;
    /** Why there's no video of the fix, or no picture. */
    whyNoAfter?: string;
    /** Claude was asked for a video. Dogear didn't always ask. */
    askedForVideo?: boolean;
    stillWrong?: Again[];
    app: string;
    window: string;
    at: string;
    picture: string;
    /** The picture, small. Older notes don't have it. */
    thumbnail?: string;
    clip: string;
    frames: string[];
    clipSeconds: number;
    /** What the app said about where you were: anything can be in it. */
    place?: Record<string, unknown>;
    problem: string;
  };
}

type Which = Pick<Listed, "project" | "id">;
const which = ({ project, id }: Which) => ({ project, id });

export const notes = () => invoke<Listed[]>("notes");
export const givenToClaude = (note: Which) => invoke<void>("given_to_claude", which(note));
export const closeNote = (note: Which) => invoke<void>("close_note", which(note));
export const sendBack = (note: Which, text: string) => invoke<void>("send_back", { ...which(note), text });
/** Takes back `closeNote` or `sendBack`. */
export const checkAgain = (note: Which) => invoke<void>("check_again", which(note));
export const deleteNote = (note: Which) => invoke<void>("delete_note", which(note));
export const openNoteFolder = (note: Which) => invoke<void>("open_note_folder", which(note));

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
/** From an image to a video, and back. */
export const switchNote = () => invoke<void>("switch_note");
export const saveNote = (text: string) => invoke<void>("save_note", { text });
export const discardNote = () => invoke<void>("discard_note");

/** The settings, the notes, or what's being recorded, changed. */
export const onChanged = (then: () => void) => listen("changed", then);
/** The note box is about to show, or its note became a video or an image. */
export const onNoteBox = (then: () => void) => listen("note-box", then);
