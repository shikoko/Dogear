// The made-up notes in the readme's pictures. The shapes are the ones in src/api.ts.

/** "Now" in the pictures, so that they come out the same each time. */
export const NOW = new Date("2026-03-12T16:42:00Z");
const at = (minutesAgo) => new Date(NOW - minutesAgo * 60_000).toISOString();

/** How wide and tall the pictures of the made-up apps are. */
export const SIZE = [1600, 900];

/** The clip's pictures, by their file names. */
export const FRAMES = Array.from({ length: 8 }, (_, i) => `frames/0${i + 1}-${(9.6 * (1 - i / 7)).toFixed(1)}s-before.jpg`);
const VIDEO = { clip: "clip.mp4", frames: FRAMES, clipSeconds: 10, askedForVideo: true };
const EXES = { "Lantern Town": "lanterntown.exe", Paintbox: "paintbox.exe" };

/** `shows` is the name of its picture in take.mjs. `after`, in `rest`, is the one of it fixed. */
function note(id, status, project, shows, text, minutesAgo, { after, ...rest } = {}) {
  return {
    project,
    id,
    folder: `/notes/${shows}/${after ?? "none"}`,
    unreadable: "",
    note: {
      text,
      status,
      fix: "",
      app: EXES[project],
      window: project,
      at: at(minutesAgo),
      picture: "picture.png",
      clip: "",
      frames: [],
      clipSeconds: 0,
      problem: "",
      ...(after && { fixPicture: "fix.png" }),
      ...rest,
    },
  };
}

/** What's drawn on the picture of the lamp, as parts of its width and height. */
export const LAMP_MARKS = [
  { shape: "circle", from: [0.53, 0.47], to: [0.645, 0.835] },
  { shape: "arrow", from: [0.81, 0.37], to: [0.705, 0.505] },
];
const DRAWN = { marks: LAMP_MARKS, markedPicture: "marked.png", thumbnail: "marked.png" };

const SQUARE = { fixBranch: "fix/town-square", fixSteps: ["Pull", "Build", "Restart the game"] };
export const BENCH = "The bench is blocking the door";
export const LAMP = "The lamp shines through the wall";
const DAY = 24 * 60;

/** What the game tells Dogear about itself. */
const TOLD = { branch: "develop", place: { area: "Town square", weather: "clear", position: { x: 950, y: 826 }, commit: "7c1f0d2" } };

export const newBench = note("bench", "new", "Lantern Town", "bench", BENCH, 0, { ...VIDEO, ...TOLD });

/** While things are being noted. */
export const noting = [
  note("light", "check", "Lantern Town", "light", LAMP, 95, {
    ...VIDEO,
    kind: "look",
    part: "Lamps",
    ...DRAWN,
    ...SQUARE,
    after: "lightFixed",
    fix: "The lamp now casts shadows, so its light stops at the wall.",
  }),
  note("rain", "claude", "Lantern Town", "rain", "Rain falls in front of the bag when it's open", 64, { kind: "look", part: "Bag", moved: [{ to: "claude", at: at(58) }] }),
  newBench,
  note("bag", "new", "Lantern Town", "bag", "The bag cuts off long descriptions", 21),
  note("layers", "fixed", "Paintbox", "layers", "The layer list jumps when I rename one", DAY * 3, { kind: "behaviour", part: "Layers" }),
];

/** Once Claude has fixed them. */
export const fixed = [
  note("bench", "check", "Lantern Town", "bench", BENCH, 42, {
    ...VIDEO,
    ...SQUARE,
    after: "benchFixed",
    fix: "Moved the bench under the window, so the door opens all the way.",
  }),
  note("light", "check", "Lantern Town", "light", LAMP, 137, {
    ...VIDEO,
    ...DRAWN,
    ...SQUARE,
    after: "lightFixed",
    fix: "The lamp now casts shadows, so its light stops at the wall.",
  }),
  note("bag", "check", "Lantern Town", "bag", "The bag cuts off long descriptions", 63, {
    ...SQUARE,
    after: "bagFixed",
    fix: "Long descriptions now go on to the next line.",
  }),
  note("layers", "check", "Paintbox", "layers", "The layer list jumps when I rename one", 80, {
    after: "layersFixed",
    fixBranch: "fix/layer-list",
    fixSteps: ["Pull", "Restart the app"],
    fix: "The list stays where it was after you rename a layer.",
  }),
  note("rain", "claude", "Lantern Town", "rain", "Rain falls in front of the bag when it's open", 106),
  note("undo", "fixed", "Paintbox", "layersFixed", "Undo skips a step after a fill", DAY * 3),
];

export const overview = {
  settings: {
    shortcut: "Alt+Q",
    videoShortcut: "",
    planShortcut: "Alt+A",
    seconds: 10,
    paused: false,
    autoUpdate: true,
    apps: Object.entries(EXES).map(([project, exe]) => ({ exe, project })),
    names: {},
  },
  folder: "C:\\Users\\you\\Dogear",
  recording: { exe: "lanterntown.exe", title: "Lantern Town" },
  recordingProblem: "",
  settingsProblem: "",
  shortcutProblem: "",
  running: [],
  secondsRange: [3, 30],
  update: { version: "0.1.0", supported: true, betas: true, stage: "idle", found: "", checked: at(12), problem: "" },
  running: [],
};

/** Claude Code is connected, and hasn't used Dogear yet. */
export const connection = { claude: "on", other: "", claudeUsed: "", another: null, settings: "{}", message: "" };

/** The cloud copy isn't set up. */
export const cloudCopy = {
  stage: "off",
  supported: true,
  step: "",
  projects: [],
  used: 0,
  most: 0,
  waiting: 0,
  left: 0,
  copied: null,
  asked: null,
  offline: false,
  problem: "",
};

/** The note box. Its picture and strip are added in take.mjs. */
export const noteBox = {
  number: 1,
  exe: "lanterntown.exe",
  window: "Lantern Town",
  project: "Lantern Town",
  projects: [],
  video: false,
  shortcut: "Alt+Q",
  again: true,
  picture: "",
  pictureSize: SIZE,
  strip: [],
  seconds: 10,
  problem: "",
};

/** The note box for an app that isn't on the list. */
export const notListed = { ...noteBox, exe: "paintbox.exe", window: "Paintbox", project: null };
