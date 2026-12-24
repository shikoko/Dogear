# The plan

## Done

All in `src-tauri/src`, with tests:

| File | What it does |
| --- | --- |
| `target.rs` | Which window is in front, the apps with a window open, where a window is, putting an app back in front |
| `capture.rs` | `Recorder` follows one window into the ring at 12 pictures a second; `still` takes one full-size picture |
| `ring.rs` | The last seconds, in memory. Windows only sends a picture when something changes, so the ring keeps the one that was showing when the clip begins |
| `clip.rs` | Makes `clip.mp4` (H.264, Windows' own encoder), and picks up to 8 pictures from the clip for Claude |
| `note.rs` | A note's `note.json`, and `note.md`, which tells Claude what was said and how to answer |
| `store.rs` | The notes on disk: create, change, list, and move to the Recycle Bin |
| `settings.rs` | The shortcut, the clip's length, and which app belongs to which project |

`examples/probe.rs` records a window without the app. Checked on Windows 11 with a small window (902 x 532): 12 pictures a
second, a still in under 0.1 s, no border around the window, and an MP4 that plays the right way up in Edge.

`package.json` has the front end's libraries, but **there's no front end yet**, and no `tauri.conf.json`, `build.rs`,
`main.rs`, capabilities or icons, so `npm run dev`, `npm run build` and `npm run tauri` don't work yet.

## Next: the first version

1. **The app's shell.** `build.rs`, `main.rs`, `tauri.conf.json` (identifier `io.github.shikoko.dogear`), capabilities, a
   single instance, and an icon: a dark blue page with its top right corner folded over in yellow, clear at 16 pixels.
   A tray icon with Open notebook, Pause recording and Quit. Closing the notebook leaves Dogear in the tray.
2. **Following the front window.** Look about three times a second. An app on the list: record it. Dogear's own windows:
   leave the recording as it is. Anything else, or paused: stop after about two seconds, which also forgets the recording.
   Keep the decision itself a plain function, with tests.
3. **The shortcut,** `Ctrl+F9` to start with, and changeable. If another app has it, say so in the notebook. When pressed:
   note the window in front, take the clip and the still *before* showing the note box, then show it.
4. **The note box.** Small, always on top, near the bottom left of the window it's about, with the folded corner. Shows a
   small picture and the project. Enter saves, Escape throws the note away, and both put the app back in front
   (`target::bring_back`). For an app that isn't on the list: ask to add it first, with a project name, and record nothing
   until the user says yes.
5. **Saving,** in this order, off the main thread: `Store::create` with the words, then `picture.png`, then `clip.mp4` and
   `frames/`, adding each to the note with `Store::change`. Name the frames by seconds before the shortcut
   (`01-9.6s-before.jpg`). If something fails, put why in `problem`.
6. **The notebook window.** Notes grouped into Check this, With Claude, New and Fixed, with a project filter. A note shows
   its picture, the clip, what you said, and Claude's `fix`. Buttons by status:
   - New: **Copy for Claude** (copies a message with the path of `note.md`, and moves it to With Claude)
   - Check this: **Fixed** (also bins the clip) and **Still wrong** (asks what's still wrong, adds it to the note, and sends
     it back)
   - Any: open its folder, or delete it (to the Recycle Bin)

   Claude edits `note.json` from outside, so look for changes while the window is showing. A note that can't be read
   (`unreadable`) is shown, saying why.
7. **Settings** in the notebook: which apps are recorded (choose from the open ones), their projects, the shortcut and the
   clip's length. Always show what's being recorded now.

## Not checked yet

- Feast of the Forgotten in full screen, with DLSS and frame generation: whether it records at all, and whether it slows the
  game. This matters most, so try it with the probe before building much on top.
- 4K windows, and how much processor and graphics card time following a window takes.
- Memory while a clip is made: the encoder's queue has no limit, so a 10-second clip could briefly take about 450 MB.
- Apps run as administrator.

## Later

- Speaking a note instead of typing it, turned into text on this computer.
- An add-on for Feast of the Forgotten: the exact position and view, the time of day and the weather, and **Take me there**.
  The game already has the commands `go`, `weather`, `night` and `townday`.
- Add-ons for Tributary and MATHOM: the version, which screen is open, recent errors.
- An installer and updates, like Tributary's. macOS and Linux.
