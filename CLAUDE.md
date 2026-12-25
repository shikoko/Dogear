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
- **A test plan's command only runs when the user presses Run,** each time, with the whole command in view. An AI can write
  one in a plan, but can never start it, and there's no MCP tool for that. Only the user chooses the folder it runs in.
- **A command for the app's own console runs in the app only when the user presses it,** by its number in the small box or its
  button in the notebook, and only if the app names that command in its live file. Dogear copies any other. The app runs it
  with its own code, and never as text.
- **The user never sees a command that goes somewhere, only Go there.** An agent writes it after `There:` in a plan, and
  Dogear refuses a plan with a `go` command anywhere else.
- **An AI can use the notes by itself, over MCP** (`dogear.exe mcp`). It runs on the user's PC and has no AI and no key of its
  own. Whatever an AI has to know is in the server's own words, so that it works with any AI and not only Claude.
- **The cloud copy is the user's own.** It's in their Cloudflare account, never on a server of the project's, and only has the
  projects they turned on. It has to stay within what's free there. The notes on the PC are the real ones.
- **The cloud copy's server can be newer than the Dogear that uses it,** as GitHub puts it there after a merge. So it has to
  go on working with the last betas, and nothing can be taken out of what it tells Dogear (`notes/src/done.rs`).
- **Built like Tributary** (`shikoko/tributary`): Tauri 2, Rust, React and TypeScript.

## Rules

- No file of code over 500 lines; aim for under 300. When one nears the limit, split it by what its parts do rather than
  squeezing lines together. Tests count. Lock files, files a tool writes, JSON data and Markdown don't.
- **The style is consistent.** Anything new is made of the app's own parts: the pixelated buttons (`pixel-button.css`), the
  quiet ones, the pictures made of lights (`dots.tsx`), and the colours and fonts in `theme.css`. Before drawing or building
  a screen, look at the ones that are there, and use the same button for the same kind of thing. A drawing follows this too.
- Everything the user reads is in plain, short sentences: the app, commit messages and pull requests.
- `unsafe` is only allowed in `src-tauri/src/target.rs` and `src-tauri/src/gpu.rs`. App code returns errors instead of panicking.
- Before pushing, from `src-tauri`: `cargo fmt --all --check`, `cargo clippy --workspace --all-targets -- -D warnings` and
  `cargo test --workspace`. Then `npm run lint`, `npm test`, `npm run build`, `npm run setup:build` and
  `npm run test:browser`. If you changed `src-tauri/hear`, which isn't in the workspace, also run
  `node tools/hear.mjs check <your Rust target>`. The Checks workflow runs them all, and tests the real app on Windows (`npm run test:desktop`).
- Test recording on a window you opened yourself, not on the user's own windows.
- The pipelines stay free. Use only GitHub's standard machines (`ubuntu-24.04`, `windows-latest` and `windows-11-arm`), which
  cost nothing while the repository is public. No larger machines, and no paid services such as code signing. Before the
  repository becomes private, tell the user what the pipelines would cost.

## Branches, commits and pull requests

The same as Tributary's.

- **`develop` is where work comes together.** Make a branch from it for each change, and open a pull request into it. Name
  the branch for the kind of work, then what it's about: `feature/…`, `fix/…`, `docs/…` or `website/…`, and never with
  "claude" in it.
- **`main` is what's released.** It only changes through a pull request from `develop`, and every merge into it is a
  release for everyone. Ask the user before merging into it.
- **Every merge into `develop` is a beta** for the copies that get betas, unless it only changes documentation.
- **Label every pull request into `develop`** with one of `fix`, `feature` or `breaking`. It decides the next version, and
  the Labels check fails without one.
- **`updates` holds the beta channel,** written by the Build workflow. Don't commit to it by hand.
- **Rebase right before merging:** put the branch on the tip of `develop` and push it with `--force-with-lease`. Check that
  `gh api repos/shikoko/Dogear/compare/develop...<branch> --jq .behind_by` says `0`. If the checks had passed and the rebase
  had no conflicts, merge without waiting for them again. Merge one pull request at a time. A pull request from `develop`
  into `main` isn't rebased.
- **Always a merge commit,** into `develop` and into `main`: never "Squash and merge" or "Rebase and merge".
- **Releases:** `docs/releasing.md` says how. The pull request into `main` has `.github/release-checklist.md` as its
  description. Tick only what you've checked yourself. Tick the user's items only once they say they've done them.
- **No attribution lines, anywhere:** no "Co-Authored-By: Claude", "Claude-Session:", "Generated with Claude Code" or
  similar in commits, pull requests or comments. `.claude/settings.json` turns off the automatic ones. A cloud session can
  add a "Generated by Claude Code" footer to what it writes on GitHub. The Tidy footers workflow removes it: check that it
  did.
- **Commits are the user's.** Author and committer are the repository's owner, never Claude, and commits from a cloud
  session aren't signed with the session's key.
- **Commit messages:** an imperative, specific subject under 72 characters ("Remember the window's position between
  launches", not "Window improvements"), then a body wrapped at 72 columns saying what changed and why.
- **Pull requests:** start with the problem, in one or two sentences. Then **Changes**, a short list of what it does. Then
  **Tested**: what was run and the results, and what couldn't be tested, with the reason.
- **Only facts about the change,** with no commentary, and nothing that sounds unsure. Every sentence should read well
  quoted on its own. Mention side effects (regenerated files, updated libraries, changed defaults) at the end.
