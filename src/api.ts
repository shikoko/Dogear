// What the windows ask the app for. The shapes match commands.rs, note_box.rs and settings.rs.
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { Mark, Size } from "./lib/marks";
import type { Plan } from "./planApi";

export interface AppRule {
  exe: string;
  project: string;
}

export interface Settings {
  /** Opens the note box. */
  shortcut: string;
  /** Opens it for a video. Then the other one is for an image. Empty if there's only one shortcut. */
  videoShortcut: string;
  /** Shows the step of the test plan you're on. Empty if you don't want one. */
  planShortcut: string;
  seconds: number;
  paused: boolean;
  apps: AppRule[];
  /** What you call the projects, by their folders' names. */
  names: Record<string, string>;
  /** Look for new versions of Dogear by itself. */
  autoUpdate: boolean;
  /** Names to listen for when you talk. The projects' own needn't be here. */
  spokenNames: string[];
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
  /** An app on the list that's still opening, so it can't be recorded yet. */
  waitingFor: Target | null;
  recordingProblem: string;
  settingsProblem: string;
  shortcutProblem: string;
  secondsRange: [number, number];
  update: Update;
  running: Running[];
}

/** An app that's running and tells Dogear about itself (running.rs). */
export interface Running {
  project: string;
  /** Empty if it doesn't say. */
  version: string;
  /** It can take you to where you made a note. */
  takesYouThere?: boolean;
  /** The first words of the commands that it runs for you. */
  runsCommands?: string[];
}

/** The version of Dogear that's running, and a newer one if there is one (updates.rs). */
export interface Update {
  version: string;
  /** False for a copy built from the source, which doesn't update itself. */
  supported: boolean;
  betas: boolean;
  stage: "idle" | "checking" | "downloading" | "ready" | "installing";
  found: string;
  checked: string | null;
  problem: string;
}

export interface NoteView {
  number: number;
  exe: string;
  window: string;
  project: string | null;
  /** The projects there are, for an app that isn't on the list. */
  projects: string[];
  /** The clip is saved too, not only the picture. */
  video: boolean;
  /** What switches between an image and a video. */
  shortcut: string;
  /** It's the only shortcut, so it's pressed again for that. */
  again: boolean;
  picture: string;
  /** How wide and tall the full-size picture is. */
  pictureSize: Size | null;
  /** A few small pictures from the clip, in order. */
  strip: string[];
  seconds: number;
  problem: string;
  /** Which step of the test plan you say is wrong: "Step 9 of 13". Empty for any other note. */
  step: string;
  /** Escape goes back to the step. */
  back: boolean;
  /** You can hold Tab and talk. */
  talk: boolean;
  /** The version of the plan's app, in its own words, if that's in front and says it. */
  version: string;
  /** Shows the step from any app. Empty if there's no such shortcut, or nothing left to do in the plan. */
  planShortcut: string;
  /** The test plan, while its step is showing. Then nothing is typed yet. */
  plan: Plan | null;
  /** The note that the step checks. */
  checks: Listed | null;
  running: Running[];
}

export type Status = "new" | "claude" | "check" | "fixed";

/** The note went to Claude, came back, or was marked fixed. */
export interface Moved {
  to: Status;
  at: string;
}

/** What's kept of a note you marked fixed, also after you delete it (fixed.rs). */
export interface Fixed {
  project: string;
  /** When the note was made, which tells it apart from the others. */
  at: string;
  fixedAt: string;
  /** How many fixes it took. */
  tries: number;
  /** Its kind (labels.ts), if it had one. */
  kind?: string;
  /** Notes from before Dogear wrote this down don't have it all. */
  moved: Moved[];
}

/** A fix that didn't do it, and what you said about it. */
export interface Again {
  fix: string;
  fixBranch?: string;
  fixSteps?: string[];
  fixPicture?: string;
  fixVersion?: string;
  fixVideo?: string;
  fixIsPreview?: boolean;
  whyNoAfter?: string;
  text: string;
  /** How it looked when you said that, and the seconds around it. */
  picture?: string;
  clip?: string;
}

/** Something you added to a note after you made it. */
export interface Added {
  text: string;
  at: string;
  /** How many fixes hadn't done it by then. */
  tries?: number;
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
    /** What you added later, the oldest first. */
    added?: Added[];
    /** You changed the note after Claude got it. */
    unread?: boolean;
    status: Status;
    /** What's wrong, as one of a few words that are always the same, and which part of the app it's about (labels.ts). */
    kind?: string;
    part?: string;
    /** You chose them yourself, so an AI leaves them as they are. */
    yourLabels?: boolean;
    fix: string;
    /** The git branch the fix is on. */
    fixBranch?: string;
    /** What to do before the fix shows, in order. */
    fixSteps?: string[];
    /** The app's first version with the fix, in the app's own words. */
    fixVersion?: string;
    /** Claude's picture of it fixed. */
    fixPicture?: string;
    /** Claude's video of it fixed. */
    fixVideo?: string;
    /** They show the fix in a preview, not in the running app. */
    fixIsPreview?: boolean;
    /** Why there's no video of the fix, or no picture. */
    whyNoAfter?: string;
    /** Claude was asked for a video. Dogear didn't always ask. */
    askedForVideo?: boolean;
    /** When you marked it fixed. Its videos stay for a week. */
    fixedAt?: string;
    /** Where it went and when, the oldest first. Older notes don't have it all. */
    moved?: Moved[];
    stillWrong?: Again[];
    app: string;
    window: string;
    at: string;
    picture: string;
    /** The picture with what you drew on it, if you did. */
    markedPicture?: string;
    /** The picture, small. Older notes don't have it. */
    thumbnail?: string;
    clip: string;
    frames: string[];
    clipSeconds: number;
    /** The git branch the app's project was on. */
    branch?: string;
    /** What the app said about where you were: anything can be in it. */
    place?: Record<string, unknown>;
    /** The test plan you were on, and the key of its step. */
    plan?: string;
    step?: string;
    problem: string;
  };
}

type Which = Pick<Listed, "project" | "id">;
const which = ({ project, id }: Which) => ({ project, id });

export const notes = () => invoke<Listed[]>("notes");
/** Every note you marked fixed, with the deleted ones. */
export const fixedNotes = () => invoke<Fixed[]>("fixed_notes");
export const givenToClaude = (note: Which) => invoke<void>("given_to_claude", which(note));
export const closeNote = (note: Which) => invoke<void>("close_note", which(note));
export const sendBack = (note: Which, text: string) => invoke<void>("send_back", { ...which(note), text });
/** Changes what you said. */
export const editNote = (note: Which, text: string) => invoke<void>("edit_note", { ...which(note), text });
export const addToNote = (note: Which, text: string) => invoke<void>("add_to_note", { ...which(note), text });
/** Changes the addition with this number, from 0. No text removes it. */
export const editAdded = (note: Which, at: number, text: string) => invoke<void>("edit_added", { ...which(note), at, text });
/** With neither, it's up to Claude again. */
export const labelNote = (note: Which, kind: string, part: string) => invoke<void>("label_note", { ...which(note), kind, part });
/** Calls a part of the app something else in all of the project's notes. With the name of another part, they become one. */
export const renamePart = (project: string, from: string, to: string) => invoke<void>("rename_part", { project, from, to });
/** Takes back `closeNote` or `sendBack`. */
export const checkAgain = (note: Which) => invoke<void>("check_again", which(note));
export const deleteNote = (note: Which) => invoke<void>("delete_note", which(note));
/** Back to the spot in the app where you made it. It fails with the reason, if the app can't. With `stays`, the small box
 * stays open. */
export const takeMeThere = (note: Which, stays: boolean) => invoke<void>("take_me_there", { ...which(note), stays });
/** The same, to a place that a test plan's step has. */
export const takeMeTo = (project: string, command: string, stays: boolean) => invoke<void>("take_me_to", { project, command, stays });
/** Has the app run a command of a test plan's step. It fails with the reason, if the app couldn't. */
export const runInApp = (project: string, command: string) => invoke<void>("run_in_app", { project, command });
export const openNoteFolder = (note: Which) => invoke<void>("open_note_folder", which(note));

export const overview = () => invoke<Overview>("overview");
/** The open windows, sorted by app. */
export const openApps = () => invoke<Target[]>("open_apps");
/** What an app looks like now, or in its newest note: null if there's no picture of it yet. */
export const appPicture = (exe: string) => invoke<string | null>("app_picture", { exe });
export const addApp = (exe: string, project: string) => invoke<void>("add_app", { exe, project });
export const removeApp = (exe: string) => invoke<void>("remove_app", { exe });
/** An empty name gives it its folder's name again. */
export const nameProject = (project: string, name: string) => invoke<void>("name_project", { project, name });
export const setSeconds = (seconds: number) => invoke<void>("set_seconds", { seconds });
export const setPaused = (paused: boolean) => invoke<void>("set_paused", { paused });
export const setShortcut = (shortcut: string) => invoke<void>("set_shortcut", { shortcut });
/** Empty for only one shortcut. */
export const setVideoShortcut = (shortcut: string) => invoke<void>("set_video_shortcut", { shortcut });
/** Empty for none. */
export const setPlanShortcut = (shortcut: string) => invoke<void>("set_plan_shortcut", { shortcut });

/** Whether an AI can use Dogear by itself (connect.rs). */
export interface Connection {
  /** `other`: Claude Code uses another copy of Dogear. */
  claude: "missing" | "off" | "on" | "other";
  /** The program of that other copy. */
  other: string;
  /** When Claude Code last used Dogear, or empty. */
  claudeUsed: string;
  /** The last time another AI did. */
  another: { name: string; at: string } | null;
  /** What other AI tools take in their settings. */
  settings: string;
  /** What to paste to Claude, so that it connects itself. */
  message: string;
}

export const connection = () => invoke<Connection>("connection");
export const connectClaude = () => invoke<void>("connect_claude");
export const disconnectClaude = () => invoke<void>("disconnect_claude");

export const checkForUpdate = () => invoke<void>("check_for_update");
/** Only comes back if it didn't work: Dogear closes and opens again. */
export const restartToUpdate = () => invoke<void>("restart_to_update");
export const setAutoUpdate = (on: boolean) => invoke<void>("set_auto_update", { on });
export const setBetas = (on: boolean) => invoke<void>("set_betas", { on });

export const noteBox = () => invoke<NoteView | null>("note_box");
export const addAndNote = (project: string) => invoke<NoteView | null>("add_and_note", { project });
/** From an image to a video, and back. */
export const switchNote = () => invoke<void>("switch_note");
/** Makes the note box large, to draw on the picture, and small again. */
export const drawOnNote = (drawing: boolean) => invoke<void>("draw_on_note", { drawing });
/** Makes the small box this tall, before the screen's scaling. */
export const fitNote = (height: number) => invoke<void>("fit_note", { height });
export const saveNote = (text: string, marks: Mark[]) => invoke<void>("save_note", { text, marks });
export const discardNote = () => invoke<void>("discard_note");

/** The settings, the notes, or what's being recorded, changed. */
export const onChanged = (then: () => void) => listen("changed", then);
/** One of Dogear's shortcuts was pressed in the notebook, which doesn't get those keys itself. */
export const onShortcut = (then: (shortcut: string) => void) => listen<string>("shortcut", (event) => then(event.payload));
/** The note box is about to show, or shows something else now: a video, an image, or the step of a plan. */
export const onNoteBox = (then: () => void) => listen("note-box", then);
