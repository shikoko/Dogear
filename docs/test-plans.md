# Writing a test plan for Dogear

Dogear shows a test plan to the person who tests what you built. They tick the steps off, copy the commands and answer
your questions, in Dogear's notebook or in a small box over the app they're testing. When you want them to try something,
write the plan as a file instead of only saying it.

**If you have Dogear's tools** (`send_plan` and `read_results`), use them instead of writing the file. `send_plan` says at
once what's wrong in a plan. What follows is the same for both.

## Where

In the `plans` folder of the project's own folder, beside the notes they give you:

    %USERPROFILE%\Dogear\<project>\plans\<name>.md

Make the folder if it's missing. The plan that was changed last is the one they see.

- **Keep one plan for each branch.** Look in the folder first. If there's a plan with your branch in it, change that file,
  after a new build too. Don't start another one.
- **Start a new file only for other work.** Name it after the branch, with `-` for `/`: `feature-rainy-evenings.md`.
- A step keeps its answer for as long as its words stay the same, so leave the words of a finished step alone. Take out
  the steps that don't matter any more, and add new ones.
- Write to another name first, then move it over, so Dogear never reads half a file. Save it as UTF-8.

## What's in it

Markdown, in this order:

```markdown
# Rainy evenings
Branch: feature/rainy-evenings
Version: 0.4.12

## Build
- Pull and build. If it fails, stop and copy the error: `npm run game`
- Start the game. The menu shows the town at dusk

## Try it on a copy
- Fill the puddles in the square
  Menu: Tools > Lantern Town > Weather > Fill the Puddles
  Wait: a few minutes
  See: A window says how many puddles it filled
  See: The square opens, and the stones are wet
- Stop: Tell me it's done, so I can read the copy's report

## The old well
- Draw water from the well
  Do: Go to the well: `go well`
  Do: Make the moon full: `moon full`
  Do: Lower the bucket
  See: It comes up full, and the water shines

## Your notes
- The bench is out of the doorway: `go 120 40 8` [note: 2026-12-24 184210 the-bench-is-blocking-the-door]

## A walk in the rain
- The lamps come on by themselves: `weather rain`, `weather clear`

## Questions
- Is the rain too heavy to see through?
```

- **`#` is the plan's title,** and `Branch:` under it is the git branch to test. Always
  give the branch: it's how one plan is told from another.
- **`Version:` is the version of the app to test,** exactly as the app says it in its live file (`telling-dogear.md`).
  Dogear says so if another one is running, and keeps the version with each answer. Leave it out if there are none.
- **`##` starts a section.** Keep to a few, in the order they're done.
- **Each list item is one step:** one thing to test, in one short sentence.
- **If it takes more than one action, each goes on a line under the step,** in the order they happen. The lines start with
  two spaces, and there can be several of each:
  - `Do:` is one action, with its command at the end if it has one.
  - `Menu:` is the way through a menu, with `>` between the parts.
  - `Wait:` is how long it takes, in a few words.
  - `See:` is one thing they should see. Write one line for each.
- **A command goes between backticks at the end of the step, or of the `Do:` line it's for,** after a colon, with a comma
  between two. Each one gets a button and a key that copies it. A step can have as many as nine, but one or two are easier.
- **`Stop:` starts a step where they must report back** before they go on. Say why you need it.
- **`[note: …]` ties a step to a note of theirs that it checks.** Write the name of the note's folder. The step then shows
  their picture and yours, and their answer closes the note or sends it back. Set the note's `status` to `"check"` first,
  as its `note.md` says.
- **Every note that this build fixes belongs in a step,** the one where they can see it. If a step checks several, write
  `[note: …, …]` with a comma between them. They come one after another, and each gets its own answer.
- **A section called `Questions` has what you want to know.** Each item gets a box for the answer.
- Any other sentence under a heading is shown with that section's steps.

## After a new build

Change the same file, with its new `Version:`, and open only the steps that your change touches:

- **A step to test again gets `[again: …]` at its end,** with what changed. The step opens again, and shows what they said
  the last time. Other words after `again:` open it once more, so say something new each time.
- **A step that was wrong opens by itself** when you set `status` to `"check"` in the note they made there, as its
  `note.md` says. The same goes for a step with `[note: …]`. Neither needs `[again: …]`.
- If they have to build again, the step for that needs it too.

```markdown
- Pull and build. If it fails, stop and copy the error: `npm run game` [again: brighter lamps]
- The lamps come on by themselves: `weather rain`, `weather clear` [again: they're brighter now]
```

## What comes back

They copy the results and paste them to you, at a stop or at the end. The message says what was done, what was wrong, what
they answered and what's left. Something wrong is an ordinary note, and the message says where it is. Read its `note.md`.

You can also look for yourself. Dogear keeps the answers beside the plan, in `<name>.json`:

```json
{
  "on": "is the rain too heavy to see through?",
  "steps": {
    "start the game. the menu shows the town at dusk": { "verdict": "done", "told": true },
    "the lamps come on by themselves": { "verdict": "wrong", "text": "One stays dark", "note": "2026-12-24 190355 one-stays-dark" }
  }
}
```

- Each step is under its own words, in small letters and without its commands and the lines under it. If it checks several
  notes, there's one for each, with the note's name after the words: `walk up to the bakery [2026-12-24 184210 the-bench]`.
- `verdict` is `done`, `wrong` or `skipped`. A step that isn't there hasn't been answered.
- `text` is what they typed, `note` is the folder of the note they made there, and `told` means it was in results they
  copied for you.
- `version` is what the plan said when they answered.
- `again` is what the step said when they tested it again, and `before` has what they said the times before.
- `on` is the step they're at. It's empty until they start.

Never write in that file: it's theirs.
