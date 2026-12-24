# Working on Dogear

Dogear is a Windows app for marking what's wrong in any other app: a shortcut, a typed note, a picture and the last
seconds of video, kept as files Claude can read. `docs/plan.md` has the design, what's done and what's next.

## Decisions already made

- **It works with any app, without changes to that app.** Anything only one project can give (a position in a game, say)
  is an optional add-on, never needed.
- **It only records apps the user has added.** Never the whole screen, and never an app that isn't on the list, not even
  one picture. What's recorded stays in memory until a note is made.
- **What the user typed is saved first,** before the picture and the clip, so a failure there can't lose it.
- **Notes are plain files** in `%USERPROFILE%\Dogear` (`DOGEAR_HOME` changes it, for trying things). Not in AppData: a
  session of the Claude app sees its own private copy of that.
- **Claude never closes a note.** It sets `status` to `check`; the user decides `fixed`.
- **Built like Tributary** (`shikoko/tributary`): Tauri 2, Rust, React and TypeScript.

## Rules

- No attribution lines in commits, pull requests or comments. `.claude/settings.json` turns off the automatic ones.
- No file of code over 500 lines; aim for under 300.
- Everything the user reads is in plain, short sentences: the app, commit messages and pull requests.
- `unsafe` is only allowed in `src-tauri/src/target.rs`. App code returns errors instead of panicking.
- Before pushing, from `src-tauri`: `cargo fmt --check`, `cargo clippy --all-targets -- -D warnings` and `cargo test`.
  Once there's a front end, also `npm run lint`, `npm test` and `npm run build`.
- Test recording on a window you opened yourself, not on the user's own windows.
