# Writing a test plan for Dogear

Dogear shows a test plan to the person who tests what you built. They tick the steps off, copy the commands and answer
your questions, in Dogear's notebook or in a small box over the app they're testing. When you want them to try something,
write the plan as a file instead of only saying it.

## Where

In the `plans` folder of the project's own folder, beside the notes they give you:

    %USERPROFILE%\Dogear\<project>\plans\<name>.md

Make the folder if it's missing. The newest file is the plan they see.

- **Write a new file for each build.** Give it a short name, like `rainy-evenings.md`. The older ones stay, out of the way.
- Change a file only to correct or continue the plan that's being tested. A step keeps its tick if its words stay the same.
- Write to another name first, then move it over, so Dogear never reads half a file. Save it as UTF-8.

## What's in it

Markdown, in this order:

```markdown
# Rainy evenings
Branch: feature/rainy-evenings

## Build
- Pull and build. If it fails, stop and copy the error: `npm run game`
- Start the game. The menu shows the town at dusk

## Try it on a copy
- Look only at the rain. The shops are closed in the copy
- Stop: Tell me it's done, so I can read the copy's report

## Your notes
- The bench is out of the doorway: `go 120 40 8` [note: 2026-12-24 184210 the-bench-is-blocking-the-door]

## A walk in the rain
- The lamps come on by themselves: `weather rain`, `weather clear`

## Questions
- Is the rain too heavy to see through?
```

- **`#` is the plan's title,** and `Branch:` under it is the git branch to test. Both can be left out.
- **`##` starts a section.** Keep to a few, in the order they're done.
- **Each list item is one step:** one thing to do or to look at, in one or two short sentences. Say what they should see.
- **Commands go between backticks at the end of the step,** after a colon, with a comma between two. Each one gets a button
  and a key that copies it. A step can have as many as nine, but one or two are easier.
- **`Stop:` starts a step where they must report back** before they go on. Say why you need it.
- **`[note: …]` ties a step to a note of theirs that it checks.** Write the name of the note's folder. The step then shows
  their picture and yours, and their answer closes the note or sends it back. Set the note's `status` to `"check"` first,
  as its `note.md` says.
- **A section called `Questions` has what you want to know.** Each item gets a box for the answer.
- Any other sentence under a heading is shown with that section's steps.

## What comes back

They copy the results and paste them to you, at a stop or at the end. The message says what was done, what was wrong, what
they answered and what's left. Something wrong is an ordinary note, and the message says where it is. Read its `note.md`.

You can also look for yourself. Dogear keeps the answers beside the plan, in `<name>.json`:

```json
{
  "on": "the lamps come on by themselves",
  "steps": {
    "start the game. the menu shows the town at dusk": { "verdict": "done", "told": true },
    "is the rain too heavy to see through?": { "verdict": "done", "text": "Only by the well" }
  }
}
```

- Each step is under its own words, in small letters and without its commands.
- `verdict` is `done`, `wrong` or `skipped`. A step that isn't there hasn't been answered.
- `text` is what they typed, and `told` means it was in results they copied for you.
- `on` is the step they're at. It's empty until they start.

Never write in that file: it's theirs.
