// A made-up notebook, with the kind of words that take the most room.
import type { Connection, Fixed, Listed, NoteView, Overview, Status } from "../src/api";
import type { CloudCopy } from "../src/cloudApi";
import type { Plan, Step } from "../src/planApi";

export const OVERVIEW: Overview = {
  settings: {
    shortcut: "Ctrl+Shift+F12",
    videoShortcut: "Ctrl+Alt+Shift+PageDown",
    planShortcut: "Ctrl+Alt+Shift+Insert",
    seconds: 10,
    paused: false,
    autoUpdate: true,
    apps: [
      { exe: "lantern.exe", project: "Lantern" },
      { exe: "gardenofforgottenthings-win64.exe", project: "The Garden of Forgotten Things" },
    ],
    names: {},
    spokenNames: [],
  },
  folder: "C:\\Users\\someone-with-a-long-name\\Documents\\Dogear",
  recording: { exe: "gardenofforgottenthings-win64.exe", title: "Level 2" },
  waitingFor: null,
  recordingProblem: "",
  settingsProblem: "",
  shortcutProblem: "",
  secondsRange: [3, 30],
  update: { version: "0.2.0-beta.12", supported: true, betas: true, stage: "idle", found: "", checked: null, problem: "" },
  running: [
    { project: "The Garden of Forgotten Things", version: "2026.12.24.1735", takesYouThere: true },
    { project: "Lantern", version: "0.4.11" },
  ],
};

/** Claude Code is connected to another copy of Dogear, and another AI has used this one. */
export const CONNECTION: Connection = {
  claude: "other",
  other: "C:\\Users\\someone-with-a-long-name\\Documents\\Projects\\dogear-builds\\3f9c2b7e1d4a\\dogear.exe",
  claudeUsed: "",
  another: { name: "Some AI with a long name", at: "2026-12-24T10:00:00+00:00" },
  settings: '{ "mcpServers": { "dogear": { "command": "dogear.exe", "args": ["mcp"] } } }',
  message: "Please connect yourself to Dogear.",
};

export const CLOUD: CloudCopy = {
  stage: "on",
  supported: true,
  step: "",
  projects: [
    { project: "Lantern", on: true, notes: 4, size: 86_000_000 },
    { project: "The Garden of Forgotten Things", on: false, notes: 1, size: 900_000 },
  ],
  used: 86_000_000,
  most: 9_000_000_000,
  waiting: 0,
  left: 0,
  copied: "2026-12-24T10:00:00+00:00",
  asked: null,
  offline: false,
  problem: "",
};

export function note(id: string, status: Status, text: string, project = "Lantern", rest: Partial<Listed["note"]> = {}): Listed {
  return {
    project,
    id,
    folder: `C:\\Users\\you\\Dogear\\${project}\\${id}`,
    unreadable: "",
    note: {
      text,
      status,
      fix: "",
      app: "lantern.exe",
      window: "Lantern",
      at: "2026-12-24T10:00:00+00:00",
      picture: "picture.png",
      clip: "clip.mp4",
      frames: ["frames/01-9.6s-before.jpg", "frames/02-4.0s-before.jpg", "frames/03-0.0s-before.jpg"],
      clipSeconds: 10,
      problem: "",
      ...rest,
    },
  };
}

export const NOTES: Listed[] = [
  note("1", "new", "The bench blocks the door", "Lantern", { place: { goThere: "go -134234.5 -185501.25 11661 94 -12" } }),
  note("2", "new", "The lamp flickers when you walk past it with the lantern held up, and then it stays off until you leave the room"),
  note("3", "check", "Too dark by the well", "The Garden of Forgotten Things", {
    fix: "Added a lamp by the well.",
    fixBranch: "fix/a-lamp-by-the-well-in-the-garden",
    branch: "feature/a-new-garden-behind-the-old-bakery",
    place: { level: "Lvl_TheGardenOfForgottenThings", position: { x: -134234, y: -185501, z: 11661 }, commit: "3f9c2b7e1d4a", goThere: "go -134234.5 -185501.25 11661 94 -12", version: "0.4.11-nightly.20261224" },
    fixVersion: "0.4.12-nightly.20261225",
  }),
  note("6", "check", "The gate opens the wrong way", "The Garden of Forgotten Things", {
    fix: "Turned the gate around.",
    fixVersion: "2026.12.25.1840",
  }),
  note("4", "claude", "Donaudampfschifffahrtsgesellschaftskapitän can't be selected"),
  note("5", "fixed", "No sound", "Lantern", { picture: "", clip: "", frames: [], clipSeconds: 0, fixedAt: "2026-12-24T12:00:00+00:00" }),
];

export const NOTE_BOX: NoteView = {
  number: 1,
  exe: "lantern.exe",
  window: "Lantern",
  project: "The Garden of Forgotten Things",
  projects: [],
  video: false,
  shortcut: "Ctrl+Shift+F12",
  again: true,
  picture: "",
  pictureSize: null,
  strip: [],
  seconds: 10,
  problem: "",
  step: "",
  back: false,
  talk: false,
  version: "",
  planShortcut: "Ctrl+Alt+Shift+Insert",
  plan: null,
  checks: null,
  running: [],
};

export const step = (text: string, rest: Partial<Step> = {}): Step => ({
  key: text.toLowerCase(),
  kind: "step",
  text,
  title: "",
  commands: [],
  parts: [],
  note: "",
  turn: 0,
  of: 0,
  again: "",
  was: [],
  asks: "",
  only: null,
  ...rest,
});

export const PLAN: Plan = {
  project: "Lantern",
  name: "feature-rainy-evenings-by-the-well-and-the-bakery",
  file: "C:\\Users\\you\\Dogear\\Lantern\\plans\\feature-rainy-evenings-by-the-well-and-the-bakery.md",
  at: "2026-12-24T10:00:00+00:00",
  title: "Rainy evenings",
  branch: "feature/rainy-evenings-by-the-well-and-the-bakery",
  version: "0.4.12",
  part: null,
  sections: [
    {
      name: "Build",
      about: "",
      steps: [
        step("Pull and build. If it fails, stop and copy the error", { commands: ["npm run game"], again: "Brighter lamps" }),
        step("Tell me it's done, so I can read the copy's report", { kind: "stop" }),
      ],
    },
    {
      name: "A long walk from the bakery to the well",
      about: "Take the lantern with you.",
      steps: [
        step("The lamps come on one by one, all of them stay on while it rains, and the baker says something about the weather when you walk past the bakery with the lantern", {
          commands: ["weather rain", "teleport -134234.5 -185501.25 11661 pitch -12 yaw 94", "weather clear"],
        }),
        step("Too dark by the well, before", { note: "1" }),
      ],
    },
    { name: "Questions", about: "", steps: [step("Is the rain too heavy to see through?", { kind: "ask" })] },
  ],
  on: "pull and build. if it fails, stop and copy the error",
  answers: {},
  before: { "pull and build. if it fails, stop and copy the error": { verdict: "wrong", text: "It stops at the shops", version: "0.4.11" } },
  begun: true,
  ended: false,
  unreadable: "",
};

/** Notes fixed today, a while ago and a long time ago. The first one took days, and the last one was tried four times. */
export const FIXED: Fixed[] = [[0, 12, 1], [0, 0.1, 2], [20, 0.5, 1], [200, 3, 4]].map(([ago = 0, took = 0, tries = 1]) => {
  const at = (days: number) => new Date(Date.now() - (ago + days) * 86_400_000).toISOString();
  return {
    project: "Lantern",
    at: at(took),
    fixedAt: at(0),
    tries,
    moved: [{ to: "claude", at: at(took * 0.9) }, { to: "check", at: at(took * 0.4) }, { to: "fixed", at: at(0) }],
  };
});
