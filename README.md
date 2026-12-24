# Dogear

Mark what's wrong in any app, the moment you see it. Press a shortcut, say what's wrong, and carry on. Dogear keeps a
picture of the window and the last few seconds of video, so whoever fixes it (you, or Claude) sees what you saw.

**Work in progress.** The recording and the notes on disk work and are tested. The app has the shortcut, the note box and
the settings, which haven't been tried on Windows yet. The list of notes comes next (see [the plan](docs/plan.md)).

## How it will work

1. You choose which apps Dogear may record. It never records anything else.
2. While one of them is in front, the last 10 seconds are kept in memory, and thrown away unless you make a note.
3. You press the shortcut, type what's wrong, and press Enter.
4. The note is saved as ordinary files in `Dogear` in your user folder: your words, a picture, the clip, and pictures from
   the clip for Claude, which can't watch video.
5. Once Claude says it's fixed, the note moves to **Check this**, where you choose **Fixed** or **Still wrong**.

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
