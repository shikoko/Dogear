# Dogear

Mark what's wrong in any app, the moment you see it. Press a shortcut, say what's wrong, and carry on. Dogear keeps a
picture of the window and the last few seconds of video, so whoever fixes it (you, or Claude) sees what you saw.

**Work in progress.** The recording and the notes on disk work and are tested. The shortcut and
the note box have been tried on Windows. The list of notes is new and hasn't been yet (see [the plan](docs/plan.md)).

## How it will work

1. You choose which apps Dogear may record. It never records anything else.
2. While one of them is in front, the last 10 seconds are kept in memory, and thrown away unless you make a note.
3. You press the shortcut, type what's wrong, and press Enter. Press the shortcut twice to keep the video too, or give it a shortcut of its own in the settings.
4. The note is saved as ordinary files in `Dogear` in your user folder: your words and a picture. A video adds the clip, and
   pictures from it for Claude, which can't watch video.
5. Once Claude says it's fixed, the note moves to **Check this**, where you choose **Fixed** or **Still wrong**.

## Installing it

There's no release yet. Once there is, download the setup from the
[latest release](https://github.com/shikoko/Dogear/releases/latest) and open it: `x64-setup.exe` for most PCs, or
`arm64-setup.exe` for Windows on ARM. Dogear then updates itself. It looks for a new version every six hours, which you
can turn off in its settings. Windows may warn that it doesn't know the setup, as it isn't signed with a certificate yet:
choose **More info**, then **Run anyway**.

Uninstalling leaves your notes and settings where they are.

## Try the recording

Windows (checked on 11), with [Rust](https://rustup.rs) installed. From `src-tauri`:

```powershell
cargo run --example probe
```

lists the apps with a window open, and

```powershell
cargo run --example probe -- "part of a window's title" some-folder 5
```

records that window for 5 seconds into `some-folder`. `cargo test` runs the tests.

## Licence

[MIT](LICENSE)

This software is based in part on the work of the Independent JPEG Group.
