# The prompt for continuing

Paste this into a new session, or use it as the project's instructions.

```text
You're continuing Dogear, a Windows app for marking what's wrong in any app the moment I see it. I press a shortcut, type
what's wrong, and it saves my words, a picture of the window and the last 10 seconds of video as files you can read. When
you've fixed something, the note comes back to me to check.

Repository: https://github.com/shikoko/Dogear (on my PC: D:\Projects\dogear)

Read CLAUDE.md and docs/plan.md first. CLAUDE.md has the decisions already made and the rules. docs/plan.md has what's
done, what's next and what hasn't been checked. The recording and the notes on disk are done and tested. There's no app to
open yet.

Your task: build the first version, steps 1 to 7 under "Next" in docs/plan.md, in that order.

- Before you build on the recording, ask me to open Feast of the Forgotten in full screen, then record it with
  examples/probe.rs. Tell me whether it recorded, and whether the game slowed down.
- Work on a branch, and show me the app running after step 4 (shortcut and note box) before you build the notebook.
- D:\Projects\tributary is my other app with the same foundation. Look at how it does things before inventing a new way, but
  don't change anything in it.
- The first version is done when I can add an app, press the shortcut in it, type a note, see it in the notebook with its
  picture and clip, copy it for Claude, and close it once it's fixed. Test all of that in the real app, not only in tests.
- Leave out everything under "Later" in the plan.
- Keep docs/plan.md up to date as you finish steps. Talk to me in plain words, and ask before you push to main.

This needs Windows: recording can't be built or tested in a cloud session.
```
