# The plan

## Done

All in `src-tauri/src`, with tests. The notes and the test plans, and what an AI can do with them, are a library of their
own in `src-tauri/notes/src`. It has nothing to do with windows or recording, so it runs on more than Windows:

| File | What it does |
| --- | --- |
| `target.rs` | Which window is in front, the apps with a window open, where a window is, putting an app back in front |
| `capture.rs` | `Recorder` follows one window into the ring at 30 pictures a second; `still` takes one full-size picture |
| `gpu.rs` | Has the graphics card make each picture smaller, and brings it to the app without waiting |
| `pace.rs` | Picks which of a window's pictures to record, for a steady 30 a second |
| `ring.rs` | The last seconds, in memory. Windows only sends a picture when something changes, so the ring keeps the one that was showing when the clip begins |
| `clip.rs` | Makes `clip.mp4` (H.264, Windows' own encoder), and picks up to 8 pictures from the clip for Claude |
| `note.rs`, `page.rs` | A note's `note.json`, and `note.md`, which tells Claude what was said and how to answer |
| `store.rs` | The notes on disk: create, change, list, and move to the Recycle Bin |
| `settings.rs` | The shortcut, the clip's length, which app belongs to which project, and what you call a project |
| `app.rs`, `state.rs`, `tray.rs`, `windows.rs` | Step 1: the app, what it holds on to, the icon by the clock, the windows and where the note box goes |
| `place.rs`, `setup/src/screen.rs` | Where the notebook was, so that it opens there again, and the update's window on the same screen |
| `icon.rs`, `tools/icons/` | The icon, a dog with one yellow ear, drawn for each size, and the size that fits the screen's scaling |
| `follow.rs` | Step 2: looks three times a second, and `decide` says whether to record, leave things as they are, or stop. `say` tells an app that's opening or closing from one that can't be recorded |
| `shortcut.rs` | Step 3: turns the shortcut on and changes it. If the new one is taken, the old one carries on |
| `note_box.rs`, `src/NoteBox.tsx` | Step 4: what's kept when the shortcut is pressed, the note box, adding an app from it |
| `save.rs` | Step 5: the picture, the clip and the pictures for Claude, each added to the note as soon as it's there |
| `saving.rs` | Lets Quit and an update wait until every note has its picture and clip |
| `commands.rs`, `src/Settings.tsx`, `src/RecordedApps.tsx`, `src/MakingNotes.tsx` | Step 7: the apps, the shortcut, the clip's length, pausing, and what's being recorded now |
| `notes.rs`, `src/Notebook.tsx`, `src/OpenNote.tsx`, `src/Checking.tsx` | Step 6: the notes, their pictures and clips, copying one for Claude, closing it, sending it back, and noticing Claude's changes |
| `src/Home.tsx`, `src/BigPicture.tsx`, `src/Tile.tsx` | The page Dogear opens on: the next thing to do, over a large picture |
| `src/Statistics.tsx`, `src/Calendar.tsx`, `src/lib/statistics.ts` | What got fixed, how fast and in how many tries, with a light for each day of the last year |
| `moves.rs`, `fixed.rs` | When a note went to Claude, came back and was fixed, and what's kept of a fixed note once it's deleted |
| `old_videos.rs`, `old_notes.rs` | Moves a fixed note's videos to the Recycle Bin after 7 days, and the note after 30 |
| `edit.rs`, `src/Additions.tsx`, `src/WordsBox.tsx` | Changing what you said in a note after it's made, and adding to it |
| `pending.rs` | A note that's being written: what was kept when the shortcut was pressed, and what's missing |
| `told.rs` | What an app tells Dogear about itself, if it does: where you are, its log and its git branch (`telling-dogear.md`) |
| `running.rs`, `there.rs`, `src/TakeMeThere.tsx`, `src/lib/there.ts` | The apps that are running and say something about themselves, and **Go there**, which asks one to put you back where you made a note |
| `plan_there.rs`, `src/Places.tsx`, `src/useBeen.ts` | The places of a step: finding them, their buttons, and which ones you've been to |
| `ask.rs`, `in_app.rs`, `src/useNumbers.ts`, `src/BoxCommands.tsx`, `src/Command.tsx` | Asking a running app to do something, and a step's commands in the small box and the notebook, which have it run them |
| `updates.rs`, `src/Updates.tsx` | New versions: looking for one, downloading it, and installing it when you restart or quit |
| `setup/` | Dogear's own setup window, which installs, updates and uninstalls it. It never touches the notes |
| `marks.rs`, `src/DrawOn.tsx`, `src/Marks.tsx` | Drawing circles and arrows on a note's picture, and saying in words where they are |
| `preview.rs` | The pictures shown in the note box and the settings |
| `plan.rs`, `plan_step.rs`, `plan_parts.rs`, `plan_check.rs` | Reads a test plan written in Markdown, what each step says and the menu in it, and tells an agent what's wrong with one |
| `plans.rs`, `plan_results.rs` | The plans on disk, your answers beside them, and the message with how it went |
| `plan_order.rs`, `src/Sidebar.tsx` | The order of the plans, with the parts of one round together, and which one you're testing |
| `plan_end.rs`, `src/EndPlan.tsx` | Ending a plan yourself, and going on with it |
| `src/PlanIntro.tsx`, `src/PlanEnd.tsx`, `src/Wall.tsx` | A plan's page before its first step and the one after its last, and the wall of lights behind their words |
| `plan_change.rs`, `plan_draft.rs` | Changes single steps of a plan for an agent, and leaves its other lines as they are |
| `plan_keys.rs`, `plan_answers.rs` | Which step an answer belongs to, also after the agent wrote the step in another way |
| `run_line.rs`, `runner.rs`, `run_now.rs`, `run_page.rs`, `src/RunCard.tsx`, `src/BoxRuns.tsx` | Runs a step's command when you press Run: what a `Run:` line may say, starting and stopping it, and its card |
| `printed.rs`, `says_error.rs`, `runs.rs`, `run_words.rs`, `src/Printed.tsx` | What a command printed, the lines that say error, how each one went, and that in words for an agent |
| `code_folder.rs`, `src/WhereCode.tsx` | The folder a project's commands run in, which you choose once |
| `strip.rs`, `src/Strip.tsx` | The line over the app you're in when a command ends |
| `plan_page.rs`, `src/PlanPage.tsx`, `src/AddPlan.tsx` | A plan in the notebook: its steps, the one you're on, pasting one |
| `step_box.rs`, `src/StepBox.tsx` | The step you're on, in the small box over the app |
| `mcp.rs`, `mcp/` | `dogear.exe mcp`: lets an AI read the notes, say which ones are ready to check, send a test plan, change its steps and read how it went |
| `answer.rs`, `after.rs` | An AI's answer to a note, with its After picture or video copied into the note once it's been checked |
| `copy/`, `cloud.rs`, `cloud_page.rs`, `src/CloudCopy.tsx` | The cloud copy: setting it up, keeping it up to date in the background, and **Cloud copy** in the settings |
| `cloud_key.rs` | Keeps the cloud copy's key and code with the Windows passwords |
| `../cloud/`, `cloud/` | The cloud copy's server: what runs at Cloudflare, and the notes code in it as WebAssembly |
| `mcp/cloud.rs`, `mcp/cloud_words.rs`, `done.rs` | The same tools in the cloud, what's worded differently there, and doing on the PC what an AI did there |
| `hear/` | `dogear-hear.exe`, a program of its own that listens to the microphone and writes down what you say |
| `speech.rs`, `src/useTalk.ts`, `src/Talk.tsx` | Talking to the note box: starting that program, holding **Tab**, and the lights that show your voice |
| `speech_model.rs`, `speech_page.rs`, `src/Talking.tsx` | **Talking** in the settings: downloading the speech model, deleting it, and the names it should know |
| `turns.rs` | Lets the app and the AIs change the notes, and the answers to a plan, one at a time (`.lock`, `.lock-plans`) |
| `connect.rs`, `find_claude.rs`, `src/Connect.tsx` | **Your AI** in the settings: connects Claude Code, and has what other AI tools need |

The steps are the ones below, and all of them are written. Steps 1 to 5 were tried on Windows: Bogdan added the Unreal
editor, pressed the shortcut and saved a note, which has its words, a 3840 x 2160 picture, a 10-second clip and 8 frames.
The notebook opens there without errors, and changing the shortcut to `Alt+Q` in the settings works.
The clips play there. Feast of the Forgotten records in full screen, run from the editor, and Bogdan noticed no slowdown;
no frame rates were written down. "Not checked yet" lists what's left to try.

`examples/probe.rs` records a window without the app, with a full-size picture before, during and after. Checked on Windows 11 with a small window (902 x 532): 12 pictures a
second, a still in under 0.1 s, no border around the window, and an MP4 that plays the right way up in Edge.

**The look** is the one Bogdan chose on 2026-12-24, after using the app: `docs/look.jpg`, with a made-up game. It takes
after Mathom: blue-black, told apart by shade and not by borders, with Google Sans, and JetBrains Mono for small capitals
and numbers. Both fonts come with the app. The yellow of the folded corner is for what's chosen and what needs you. Each
status has its own colour and a picture made of little lights (`dots.tsx`), and so do the **Image** and **Video** tags. The
kinds of notes each have a picture, all in one blue.
What's chosen has a bracket of yellow lights in its corners, and what's under the pointer a
grey one (`pixels.css`). **Fixed** has a tint of green and **Still wrong** one of red, and both crumble into
pixels on the left (`Verdict.tsx`). The buttons that copy for Claude, and the ones in the
settings, have stepped corners (`pixel-button.css`). Colours are only set in `src/styles/theme.css`. The layout is the one from before: a sidebar, the list of notes and the
open note beside it, with a big picture and the clip's frames.

**The settings have a sidebar of their own** (`SettingsSidebar.tsx`), with a page each for the apps, making a note, your AI,
the cloud copy and updates. Bogdan chose that on 2026-12-25 over an overview and over tabs, as everything was on one page.
Beside each page's name is how it is: how many apps there are, the shortcut, a green tick for what's on, and a yellow sign
if the cloud copy isn't copying. A shortcut that doesn't fit there isn't shown. **Back**, and the gear, go to where you were.

**The sidebar is about one project at a time,** with its test plans and its notes. Bogdan asked for that on 2026-12-24, and
chose a switch at the top (`ProjectSwitch.tsx`) over every project under each other. The switch lists the others, with how
many notes each has to check, and **All projects**. Dogear opens with the one you chose last. With only one project there's
nothing to choose. The plans are listed by their titles, the newest first, and every one with something left to do or to
tell Claude is there. Until 2026-12-25 there were three at most, and Bogdan's agent split a round of testing into five. The
finished ones are folded away under **Finished**, with the ones you ended.

**Dogear opens on Home** (`Home.tsx`), which shows the next thing to do. Bogdan asked for it on 2026-12-25, and chose one big
picture over a page of equal tiles. It's the first note to check, as Claude's picture shows it fixed. With nothing to check,
it's the first new note. Under it are the test plan with steps left, the new notes, the ones with Claude, and how many were
fixed in the last 7 days. Home and Statistics are about the project you chose, and choosing another one stays on the page.

**Statistics** (`Statistics.tsx`) looks back at 7 days, 30 days or everything: how many notes were fixed, how many of them the
first time, and how long it took from the note to fixed. That time is the middle one, as a note left over a weekend would
pull an average up. Bogdan chose the page with the numbers on 2026-12-25, with the calendar from the other drawing: a light
for each day, as GitHub does it, brighter the more was fixed. It has a whole year if the window is wide enough. Where the time
goes, with Claude or waiting for you, is only counted for notes that Dogear saw go to Claude and come back.

**A project has the name you give it,** with the pencil beside it. A game run from the Unreal editor was called
"Unrealeditor", as the editor is its program. Dogear suggests what the game's window says. The name is in `settings.json`
(`names`), and the project's folder keeps its own, as an AI may have been told that path. Over MCP both names work. Another
program of the same app, like the finished game, is suggested the same project when you add it.

An open note has your sentence under the pictures, then what Claude changed, then the details in a group (`Details.tsx`):
the app, when, the build and how smoothly it ran, then the place, what you looked at, the weather and the position. What isn't known has no row. A project nobody named, in an app that
says where you are, is called what its window says, without what's in brackets at the end. `note.md` keeps the full title.

**Changing a note after it's made.** Bogdan asked for it on 2026-12-24, and chose a pencil after the sentence, with **Add to
this note** under it. Both work on a note that's new or with Claude. In **Check this**, **Still wrong** is the way to say more.

- What you add is kept apart from the sentence, in `added`, with its time and after how many fixes you said it. So Claude can
  tell what's new. The pencil changes an addition too, and an empty one is removed.
- A change to a note that Claude has already sets `unread`. The open note says so, and **Copy again** turns yellow. Copying the
  note or reading it over MCP clears it. Until then `ready_to_check` refuses the answer, and asks the AI to read the note again.
- The folder keeps its name, because plans and copied messages point to it. If the note was made at a step of a test plan, the
  step's answer gets the new words.

**Checking what Claude fixed** has a view of its own, which **Check this** in the sidebar opens (`Checking.tsx`). Bogdan
chose it on 2026-12-24 over an overview with every note in it. It shows one note at a time, with Before and After large and
side by side, and the videos playing in their place. A side with a video has a play sign in its middle, each side's tags say
what it has, and one switch over the line between them shows the images or the videos (`BeforeAfter.tsx`). Bogdan chose that
on 2026-12-24, as a button on Before alone hid that After had a video too. Notes on the same branch come one after another, with what to do
first above them: Claude writes that in `fixSteps`. **Fixed** and **Still wrong** go on to the next note that's left. The
answered ones stay in the row below, and you can go back to one and change its answer, with no time limit. After the last
one, all the answers are shown together (`Summary.tsx`), with a button that copies what's still wrong for Claude. A round
is over once you leave with nothing left to check. After that, **Check again** on an open note does the same.

A fixed note keeps its videos for 7 days, so that checking it again brings them back too (`old_videos.rs`). `fixedAt` says
since when. Dogear looks at the start and every hour.

**A fixed note goes to the Recycle Bin after 30 days** (`old_notes.rs`). Bogdan asked for it on 2026-12-25, and opens a new
note if something breaks again. Dogear only does it by itself for a note that's still fixed, and only once the statistics have
its numbers. If `.fixed.json` can't be read, nothing goes. A note without `fixedAt`, from an older version, gets today's date, so
its 30 days start then. The list says so above the fixed notes, and an open one says until when it's kept.

A step of a test plan that checked a note stays as it was when the note is deleted. You can answer a note anywhere, so before
it goes, its answer is written down in each plan that has it. The step then shows the start of what you said, which is in the
name of the note's folder, and that the note is deleted. An agent can still send the plan again, or change that step, with
that note in it.

**A fixed note still counts once it's deleted.** Bogdan asked for statistics about them on 2026-12-25. `.fixed.json`, beside
the projects' folders, has a few dates and numbers for each note you marked fixed: its project, its kind, when you made it,
when it was fixed, how many tries it took, and when it went to Claude and came back. It never has your words or a picture, so what you
delete is gone. **Check again** takes a note out until it's fixed again. A note deleted before it's fixed isn't counted.

`moved` in `note.json` says when the note went where (`moves.rs`). If Claude answers by writing the file itself, the file's
own time counts. Notes from before that have only their next moves.

Nothing in this view moves from note to note: only the words scroll. **←** and **→** go to the previous and next note, **F**
is Fixed, **W** is Still wrong, **Space** plays and pauses, and **Ctrl+Z** undoes (`useKeys.ts`). None of them do anything
while you type what's still wrong. There, Enter sends it, as in the note box, and so does Ctrl+Enter.

**A page with nothing on it has the dog from the icon,** made of lights, with a sentence that says why it's empty and, where
it helps, a button to where there is something (`Empty.tsx`, `NoNotes.tsx`). It sleeps when there's nothing to check, wags its
tail when it's your turn, and smiles when you just copied your notes. Bogdan chose the dog on 2026-12-25, over a big sign and
over the way a note goes. It only moves while Dogear is the window you're using, so it takes nothing from a game
(`Dog.tsx`, with the drawings in `dogPictures.ts`).

**Go there puts you back where you made a note.** Bogdan said yes to it on 2026-12-25, to check fixes in the game without
looking for the spot again. The button is in **Check this**, in an open note, at a step that checks a note or has a place, and
in the small box, always with **T**.

- Dogear can't move anything in an app. It writes the note's place in a file beside the app's live file, and the app says in
  its live file how it went (`ask.rs`). `docs/telling-dogear.md` says what an app has to do, and has no names of one game.
- The button only shows while a build is running whose live file says it can (`takesYouThere`). Otherwise there's **Copy
  spot**, if the app gave its command. A note without a place has neither.
- Feast of the Forgotten brings back the spot, the view and the weather. It leaves the time of day alone, as setting the clock
  would change the saved story. So Dogear never says that the time comes back.
- **You never see a `go` command in a plan.** Bogdan asked for that on 2026-12-25. An agent writes it after `There:`, and
  you get the button. A `go` command anywhere else is refused, with how to write it (`elsewhere` in `plan_there.rs`). In a
  plan from before, it becomes the button too, and your answers stay.
  - A step can have several places. Each has its button at its own line, as the order matters, and it gets a tick once you've
    used it. **T** goes to the next one without a tick. After the last, the next click starts anew.
  - In the small box each also has its number, in the same row as the commands. The box closes after **T** only if the step
    has nothing else to do in the app.
  - The ticks are kept on the PC for the step you're on, so they're there when you come back from the app (`useBeen.ts`).
  - A place with numbers is sent as `goThere` with nothing else, so the weather stays as it is. One with a name, like
    `go baker`, is a command for the app to run, as only the app knows where they are now (`wayTo` in `lib/there.ts`).
  - A note that the step checks has more about its place. So if the step's command is the same, the note's place is sent.
- Only you can press it, as it moves you in a game you may be playing. There's no MCP tool for it.
- An app that doesn't answer in 5 seconds isn't waited for, and Dogear takes its file away, so that nothing moves you later.
- The app's window comes to the front afterwards. For a note it's the one where you made it. For a step it's the one that's
  recorded, or else the one of your newest note, as Unreal's editor has a bigger window than the game that runs in it.
- The button has the same name everywhere. The small box has all its keys on one line, so it's a short one. It was **Take
  me there** in the notebook until 2026-12-25, when Bogdan asked for one name.
- Until the app answers, a turning light takes the place of the button's picture, and of its key in the small box.

**A preview counts as an After, if it says so.** The running app is best. Claude can also show the fix in a preview, with
`fixIsPreview`, and the notebook labels it. Bogdan chose this on 2026-12-24.

**A busy game is recorded smoothly.** Copying a 4K picture out of the graphics card took 38 ms while a game kept it busy,
and Windows gave no new picture meanwhile. Now the card makes the picture smaller, and the app collects it a little later
(`gpu.rs`). In Bogdan's game that took a clip from about 18 new pictures a second to 29 or 30, on 2026-12-24. The game drew
73.6 frames a second while recording, and 74.5 without. Dogear used 62% of one core.

**Version numbers.** An app can say its version in its live file. The note keeps it, and the notebook, `note.md` and the
copied message all give it. Claude can answer with `fixVersion`, the first version with the fix. An open note in **Check
this** then says to update first, if the running app is surely older (`running.rs`, `lib/version.ts`). Only versions made
of numbers and dots are compared. For any others, the notebook gives both and you decide.

**A note with a video gets an After video.** `note.md` asks Claude for one (`fixVideo`), with a picture (`fixPicture`) if
it can't, and the reason (`whyNoAfter`). A note with only an image asks for a picture. Before and After start together and
wait for each other at the end (`useTogether.ts`). `askedForVideo` says that Claude was asked, as older notes weren't. A
video that goes back with **Still wrong** is kept, and all of a note's videos go to the Recycle Bin a week after it's fixed.
`note.md` is written again each time a note is copied for Claude, so an older note asks for a video too.

**Drawing on the picture.** A click on the note box's picture opens it large. Dragging draws a circle or an arrow, and what's
typed goes on under it. Enter saves, and Escape goes back to the small box, which then shows what's drawn from closer by.
Without that click, making a note is as quick as before. The note keeps `picture.png` as it was, and `marked.png` with the
drawing on it. `note.json` has the marks as parts of the picture's width and height, and `note.md` says where each one is.
The notebook shows the marked picture, and **Hide drawing** shows the clean one. Bogdan chose a smooth yellow line on
2026-12-24, over one of little squares. There are only two shapes and no colours or text: the sentence is for the rest. The
video isn't marked.

**Labels, filters and sorting.** Bogdan asked for them on 2026-12-25, and chose two buttons over the list, over more in the
sidebar and over a wall of pictures. A note has a `kind` and a `part` in `note.json`.

- The kind is one of eight that are always the same: look, movement, behaviour, speed, crash, sound, text and idea
  (`labels.rs`, `lib/labels.ts`). The part is what it's about in the app, like "Lamps", in the project's own words.
- Dogear has no AI, so Claude adds both when it looks at the notes, over MCP (`label_notes`) or in `note.json`. An AI left
  alone finds a new word each time. So `label_notes` only takes a part that the project has, and a new one has to be asked for
  by name, in `new_parts`. "Street lamp" and "street-lamps" are the same part.
- You can change them in the open note. Then `yourLabels` is set, and an AI leaves them as they are. With both taken away,
  they're up to the AI again. A label isn't something you said, so changing it doesn't ask Claude to read the note again.
- **Filter** has the kinds, the parts and what the app said, with how many notes each would show. Two of the same sort show
  the notes with either, and a kind with a place shows those with both. The copy button only copies what's showing. The
  filter is gone when Dogear opens again, as notes that are hidden for no reason you remember look lost.
- **By status** puts the notes in other groups and in another order (`lib/arrange.ts`), and that is kept. By part, a pencil
  renames one in all of its notes, and with another part's name the two become one.
- What the app says in its live file is for filtering too (`lib/facts.ts`). A few names are known, like `area` and `weather`.
  Any other short text shows under **More from the app**. Only what tells notes apart is offered: not a value that all notes
  have, nor one that's different in nearly each of them.
- By the time you press the shortcut, a stutter is over and the frame rate is fine again. So an app can say how long the
  longest frame took (`longestFrameMs`), and the open note says how long it stood still.
- The statistics keep the kind of a fixed note. They don't keep its part, as that's a word of yours or Claude's.

**Test plans.** The agent that builds something also says what to test. Bogdan asked on 2026-12-24 for Dogear to keep hold
of that, and chose a page in the notebook and a small box over the app. `docs/test-plans.md` tells an agent how to write a
plan as a file, and Dogear shows it by itself. A plan can also be pasted, in whatever way it's written: `plan.rs` finds the
steps, the commands, the points to stop at and the questions.

- The plan is the agent's file and the answers are Dogear's, `<name>.json` beside it, so neither writes over the other. A
  step is known by the id the agent gives it (`[id: lamps]`). One without an id is known by its words, without its commands.
- An answer stays when the agent gives its step an id, other words or another note. A step that gets a second note becomes
  two: the answer stays with the note it was about, and the new note is open. An answer is only moved in the file when
  the next one is written or the plan is sent again, and `was` in the file says what it was under. `send_plan` names the
  answers that a new plan lost, with the id that brings each back.
- There's one plan for each branch, because an agent would otherwise write a new one for every build. Pasting a plan for a
  branch that has one updates it. Dogear never deletes one by itself.
- An agent can split a round of testing into several plans. If their titles say which part each is ("part 2 of 5", "Part 2",
  "2/5" or "2."), they're listed in that order, and one never takes the place of another (`plan_order.rs`).
- **End plan** puts a plan under Finished, also with steps left, and deletes nothing (`plan_end.rs`). Bogdan asked for a
  way to end one on 2026-12-25. **Go on with it** takes it back.
  - An ended plan isn't on Home or behind `Alt+A`. Its results say that you ended it, so the agent goes on without the rest.
  - A new step, or a new `[again: …]`, brings it back by itself. Another version, other words, or a fix for a note in it
    don't. An AI can't end a plan.
- A plan opens on a page that says what it's about, and ends on one with a checkmark that draws itself. Bogdan asked for both
  on 2026-12-25. They look like Home: a large picture with tiles under it, and no list of steps beside them.
  - The words on the first page are the ones under the plan's title. Dogear counts the steps, the questions and your notes in
    it. The picture is from a note that the plan checks, or else it's made of lights.
  - The first page shows until you start, and once more for a new version (`begun` in the plan's `.json`). ← from the
    first step goes back to it. The small box goes straight to the step, as you're in the app already.
  - The last page waits until you've copied the results, so that they can't be missed. Then the button to go on fills up for
    5 seconds and opens what's next: the next part that isn't over, another plan with steps left, or Home. **Stay here**
    stops it. A plan whose results were copied before you opened it stays.
  - The checkmark only draws itself after your last answer, and not at all if Windows is set to show no animations. The
    small box has it too.
  - The dog lies beside it, watches it light up, hops, smiles and wags its tail. Bogdan asked for it on 2026-12-25 and chose
    that over a dog that looks out from behind the checkmark. In a small window only the checkmark is there.
- After a new build only some steps open again: the ones with a new `[again: …]`, and a wrong one whose note Claude has set
  to `check`. They show what you said the last time, and in which version.
- `Alt+A` shows the step you're on over the app, and closes it. It's from the plan you or your agent did something with last,
  and opening one in the notebook counts. After a part it goes on with the next one. An older plan you left doesn't come
  back by itself.
- A click in the app takes the keyboard from the small box, and the box stays where it is. Bogdan pressed its keys then, and
  nothing happened. Now it dims them and says "Alt+A to use the keys", and pressing that once gives the keyboard back. It
  only closes the box if the box has the keyboard. While you type a note there, it's the note's shortcut (`NoKeys.tsx`).
- The shortcut is only on while there's a plan with something left to do, so its keys are yours the rest of the time. It
  shows a step over any app, but it only takes a picture of an app on the list.
- In the small box, **Enter** is Done, **W** is Wrong, and **1** to **9** are for the commands. What's wrong is an ordinary
  note, with `plan` and `step` in its `note.json`. An ordinary note made while testing says which step you were on too.
- **A number runs its command in the app,** if the app's live file has the command's first word in `runsCommands`. Bogdan asked
  for it on 2026-12-25, so as not to paste each one in the game's console. Any other command is copied, and the app gets the
  keyboard, to paste it there.
  - The small box stays open either way. Bogdan asked for that too, as **2** often comes right after **1**. While the app runs
    the command, the box keeps the keyboard. Commands run one after another, however quickly you press.
  - A command that runs is yellow, like the one for **R**, and all of it shows. It has turning lights until the app answers,
    and then a tick. If the app couldn't, the box says why. One that was copied says **Copied**.
  - The app has its own list of commands and runs nothing else. Dogear can't tell a safe one from any other.
  - A note made after a number has a new picture and video, as the ones from when the box opened are from before the command
    (`went_on` in `pending.rs`).
  - In the notebook a click on a command runs it too. Bogdan asked for it on 2026-12-25. It's yellow there as well, and the
    reason is under the command if the app couldn't. The notebook stays in front, so that you can click down the list.
  - The notebook and the small box can't ask an app at the same time: the second one waits its turn (`ask.rs`).
- A step shows what it takes in the order it happens: the menu, the wait and what you should see. Bogdan chose this on
  2026-12-24, over one row of keys and over stairs. An agent writes each on a line under the step (`Do:`, `Menu:`, `Wait:`,
  `See:`), in the order they happen.
- Each thing to do has its command under it, and beside it in the small box, which covers less of the app that way. Bogdan
  chose this on 2026-12-25, over a command beside the words everywhere.
- The small box is as tall as its step, up to half of the screen, and only then it scrolls (`fit.ts`, `useFit.ts`). Bogdan
  asked for it on 2026-12-25, because they couldn't see a step at a glance and scrolled past what they were looking for.
  - The page measures the step and asks for the height. The box grows upwards, and the keyboard stays with whoever has it.
  - Each time the size changes, the box is gone for about a tenth of a second. So a step that leaves less than 40 pixels
    empty keeps the size of the one before.
  - There's always room for the line that says how to get the keys back, so a click in the app doesn't change the size.
  - It's 520 pixels wide for a step and for a note, so going from one to the other changes at most the height.
- In a plan without those lines, a menu and what you should see are still found in the step's words, and the step keeps its
  answer (`plan_parts.rs`). A sentence is only something to see if it starts like one ("It comes up full") and asks nothing
  of you. Which command goes with which action can't be told, so they stay together.
- A step can end with a question that Yes or No answers (`Ask:`), and a step after it can be for one of the two (`If yes:`,
  `If no:`). Bogdan asked on 2026-12-25 how to show steps like "Only if the command can't go on: …", which had to be ticked
  either way. They chose both ways in the list, over only the way you're on and over all of it in one step.
  - **Y** and **N** answer it, and **W** still says that something's wrong. The steps for the other answer fold into one line.
    Only the ones for your answer are counted, and only they are in the results (`plan_ways.rs`, `ways.ts`).
  - Dogear doesn't guess what depends on what. `send_plan` and `change_plan` refuse a step that starts with "Only if" or
    "If", and say how to write it. A plan written straight into the folder shows it as an ordinary step.
  - A step that checks a note can't ask something else, because a Yes would close the note.
- A step where you have to commit says so on a line of its own (`Commit:`): the branch, and whether you have to make it.
  `Files:` says what goes in and `Message:` what to write. Dogear says which branch the code is on, if it knows the
  project's folder, and never commits anything itself. Bogdan asked for this on 2026-12-25 (`plan_commit.rs`).
- A step that checks a note shows it, with Before and After, and answers it: Done closes it and Wrong sends it back, with a
  new picture beside the first. A step that checks several is one step for each, so that each gets its own answer.
- Under the branch is a light for each step (`Lights.tsx`). The one under the pointer glows, as the marks beside
  Tributary's list do, a card says which step it is, and a click opens it.
- At a stop, Enter copies the results. Only **G** goes on, so holding Enter down can't run past it.
- `Version:` in the plan is the version to test. The small box says so if the plan's app is in front and
  tells Dogear an older one, and the page does if an older one is running. A newer build of the same version, like
  0.5.66.28 for 0.5.66, is fine.

**A step's command can run from Dogear,** and Claude gets what it printed. Bogdan chose this from drawings on 2026-12-25, so
that a build error never has to be copied again.

- Only a `Run:` line in the plan gets the button. Dogear never runs a command between backticks by itself. It can be
  for the game's own console, and Dogear can't tell.
- **It only runs when you press Run, or R,** each time, and all of the command is on the screen first. An AI can't start
  one. Enter never does, so ticking steps off can't run anything. It runs what was on the screen: if the plan changed
  meanwhile, it asks you to look again.
- A command with a character that can't be seen is refused. In the small box a long command is only named, and runs from
  the notebook.
- It runs in the project's folder. You choose it once, and Dogear suggests the one the app gives in its live file. A plan
  can't set it. Dogear says so when the folder is on another branch than the plan, unless the plan said to commit on it.
- One command runs at a time, in `cmd`, without a window, an answer or administrator rights. It goes on while the notebook is
  closed. Stop ends it with everything it started, and so does Quit. Dogear doesn't update while one runs.
- A program that a command leaves open, like a game, stays open.
- All it printed is in `<name>.printed` beside the plan, up to 20 MB of each. The notebook shows the newest lines while it
  runs, then the lines that say error, or the last one. **Show all** opens at the first error.
- When it ends while you're in another app, a line says so for a few seconds. It never takes the keyboard, and `Alt+A`
  goes to its step.
- A step isn't ticked off by itself. `read_results` and **Copy results** say how each command went, with its errors.

**An AI can use Dogear by itself,** over MCP. Bogdan asked for it on 2026-12-24, to stop copying things between Dogear and
Claude. It's connected once, in the settings. After that, "check Dogear" is enough.

- The AI's own program starts `dogear.exe mcp` and talks to it over standard input and output. There's no port and no
  service, and it works while Dogear is closed. It uses the same files as the app, so copying a note still works.
- It uses no AI of its own, so there's no key and nothing extra to pay.
- It works with any AI tool that takes MCP servers. What an AI has to know is in the server's own words: its instructions,
  and what it says about each tool. The instructions are under 2,048 characters, as some versions of Claude Code cut them
  there.
- It has eight tools: `list_notes`, `label_notes`, `read_note`, `see_pictures` and `ready_to_check` for notes, and
  `send_plan`, `change_plan` and `read_results` for test plans. None of them can mark a note as fixed.
- `read_note` moves a new note to With Claude, as copying it does.
- `ready_to_check` takes as many notes as the AI has fixed, because one round had 57. Each is saved or refused by itself, and
  the AI is told which weren't saved and why.
- It asks for the same things as `note.md`, and says at once what's missing. It opens the After picture or
  video and refuses one that Dogear couldn't show, like a video that isn't finished or isn't H.264.
- `send_plan` says which notes to check on the plan's branch aren't in any of its steps, and `ready_to_check` says so for
  its notes. The agent then puts each at the step where you can see it.
- `send_plan` refuses a plan with mistakes, and says all of them at once with their lines (`plan_check.rs`). Only a project
  that Dogear knows can have one, so a wrong name doesn't make a new project.
- `change_plan` changes single steps, so a plan with 86 of them isn't sent again to change two (`plan_change.rs`). It
  replaces, adds or removes a step by its id, or changes the version. All the changes go in, or none do.
  - Every other line stays as it is. A change that would make something else of another step is refused (`plan_draft.rs`).
  - A replaced step is still the same one, so it keeps its id, its answer and its `[again: …]`, also when the agent leaves
    those out. Without an id, its old words become the id.
  - In the cloud copy, the PC gets the changes and not the whole plan, and makes them in the plan it has.
- `read_results` counts as copying the results: the new notes in it are with Claude then. It ends with the plan's text, as
  the next plan is made from it. With `without_text` it only gives the ids of the steps, which is enough for `change_plan`.
- Claude Code's own command connects it (`claude mcp add`). Dogear reads Claude Code's settings to see whether it worked, and
  never writes them.
- Claude Code can also be only in the Claude app, for its Code tab, with no `claude` command on the PC. The app downloads
  each version to a folder of its own, so Dogear looks for the newest one each time (`find_claude.rs`). It reads the same
  settings, `.claude.json` in the user's folder.
- `.asked.json` has which AIs used Dogear and when, so that the settings can show it.
- An update leaves a connected AI alone. Claude Code doesn't start a server again that was closed, so the installer moves the
  running program to `in-use`, in Dogear's folder, and puts the new one in its place (`windows/hooks.nsh`). The AI goes on
  with the old one until its session ends, and the next session starts the new one. The next update deletes the old one.
  Notes keep what an older version doesn't know, so both can work on them.
- Running the setup by hand, or uninstalling Dogear, does close the server. In Claude Code, `/mcp` connects it again after the
  setup, and so does a new session.

**The cloud copy** lets an AI read and answer the notes while the PC is off. Bogdan asked for it on 2026-12-25, chose
Cloudflare over a private GitHub repository, and chose the settings from drawings. `docs/cloud-copy.md` is for people who use
it. How it works:

- It's in the person's own Cloudflare account: one Worker, one Durable Object with the words, and R2 with the files. Dogear
  puts it there itself with a key, and replaces it when a new Dogear has another server (`copy/src/cloudflare.rs`).
- GitHub can replace it too, after a merge that changes it. Bogdan asked for that on 2026-12-25, so that an AI in the cloud
  doesn't wait for a beta. The key for it can only change that one server, and Cloudflare hands on what Dogear gave the old
  one (`copy/src/update.rs`, `docs/releasing.md`).
- So the server can be newer than Dogear on the PC. Its version starts with when its code was committed, and Dogear only
  replaces one that isn't newer (`copy/src/version.rs`). The server has to go on working with an older Dogear.
- If an AI did something there that this Dogear doesn't know, or only knows a part of, it waits there. Dogear does what came
  before it, stops copying, and says in the settings to update Dogear.
- The server runs the same Rust code as `dogear.exe mcp`, as WebAssembly, on a folder in memory (`cloud/src/tools.ts`). So the
  tools and their checks are only written once. It answers one message each time, and is built with `npm run cloud:build`.
- **The notes on the PC are the real ones.** The server keeps a list of what an AI did. Dogear does the same here
  (`Store::catch_up`), with the usual checks, and then sends the notes as they are. Until it has, the server takes no
  changes, so nothing an AI did is lost. An answer to words that have changed since isn't taken.
- Dogear looks every 3 seconds for a note that changed, and asks the server every 30 seconds for what's new. One thread does
  everything, one thing after another (`cloud.rs`).
- Only open notes and test plans of the projects that are turned on are sent. A note's files go first and its words last. Big
  pictures also get a small JPEG, which is what `see_pictures` shows.
- Of a command that ran from a plan, only the words that `read_results` gives are sent. All it printed stays on the PC.
- An AI in the cloud can't open files on the PC, so it has two more tools: `get_files` gives links to download, and
  `send_files` gives links to send an After picture or video to. The links go straight to R2 and work for 15 minutes.
- What an AI sent stays for a day, and any number of notes can have it. It's stored once, and deleted with the last note that
  has it (`cloud/src/shelf.ts`). To check a file, only the pieces that say what it is are fetched (`cloud/src/sent.ts`). So an
  answer can be about many large videos, though the server has little memory. One answer can have 300 files.
- Each file that's missing or can't be played only holds up its own note, and the AI is told which file it is and why.
- It stays within what's free: 9 of the 10 GB, and 90% of the free reads and changes in a month (`cloud/src/room.ts`).
- An AI signs in with OAuth, and the page asks for the code from the settings (`cloud/src/consent.ts`).
- `cloud.json`, beside the notes, has which projects are copied and where. What's secret is in Windows' password store.

Choices made on the way:

- Pressed while recording is paused, the shortcut makes a note with only the words. `problem` says why.
- On the desktop, the taskbar and File Explorer it does nothing: they're all `explorer.exe`.
- Pressed while a note is half written, it brings that note back instead of starting another.
- An app added from the note box gets a picture, taken after you say yes, but no clip.
- An app's card in the settings shows it as it is now if it's being recorded, or else the picture from its newest note, or
  its first letter. No picture is kept just for the card.
- Quit waits for a note's clip to be saved.
- **One shortcut or two.** Bogdan asked for the choice on 2026-12-24. With one, the default, it's an image, and pressing it
  again switches, as the next point says. With two, `videoShortcut` opens the note box with the video on, and in the note
  box each one chooses its own. A video still has the seconds before the first press. Windows doesn't give the notebook the
  keys of a shortcut that's in use, so Dogear passes them on while you choose one.
- The shortcut once is an image, and pressed again it's a video, with the seconds before the first press. A third press goes
  back. A video note keeps its picture. The note box, the list and the open note have the same
  tags, for what a note has: **Image**, **Video**, both, or none for one with only words. The list only shows their pictures, as
  the kind is there in words. Fixed bins the clip, so its Video
  tag goes too.
- A video goes on for 3 seconds after the shortcut, while you type. The game's Claude asked for that, and for 30 pictures a
  second instead of 12, to see how a dog runs.
- An app that's opening can have a window in front that Windows doesn't let anything record. The notebook says "Waiting for
  Lantern to open" at the top, and Dogear tries again three times a second. It's only called a problem after two minutes, or
  after 5 seconds if it's something else that goes wrong. Bogdan asked for this on 2026-12-24, as it looked like an error.
- When an app closes, the notebook goes back to "Not recording", also while the notebook is in front.
- A note holds on to what was recorded of its app (`Recorded`). If the app closes, or you go elsewhere, within the 3 seconds
  after the shortcut, the video ends there.
- A menu or a small window that can't be recorded doesn't stop the recording of the app it belongs to.
- A video is short if you've only just come back to the window: recording starts again each time. The note says so.
- An app can tell Dogear where you are by keeping a small file up to date. A file, because any app can write one, and it
  needs nothing from Dogear. It's always in `Dogear\.live` in the signed-in user's own folder, even when `DOGEAR_HOME` puts the
  notes elsewhere, and its paths are read again for every note. What can't be read is said in the note, under `problem`. Only apps on the list are listened to, and never while recording is paused.
- The copied message has your whole sentence, and what you added later. A button above the notes
  copies all the new ones together, with one button for each project: a message goes to one Claude.
- Claude is asked for a real picture of the fix in the running app (`fixPicture`). The open note shows it beside yours, as
  Before and After. If the note goes back, the picture is kept with that try.
- Claude writes which branch its fix is on (`fixBranch`), and the open note shows it.
- **Still wrong** copies the note for Claude again, moves it back to With Claude, and adds the fix that didn't do it and what
  you said to `note.json` (`stillWrong`) and `note.md`.
- The first shortcut was `Ctrl+F9`. Bogdan found it out of the way, so it's `Alt+Q`, which the left hand reaches.
- A game run from the Unreal editor is the same program as the editor, so adding one adds both.

- **Talking instead of typing.** Bogdan asked for it on 2026-12-24: hold a key, talk, and it becomes text on the PC, for free.
  On 2026-12-25 they chose the lights under the words over a line of them at the bottom and a microphone over the picture. It's
  off until you turn it on, as it has to download 473 MB, and then **Tab** is only for talking while you type.
  - The model is NVIDIA's Parakeet TDT 0.6B v2, on the processor, so that the game keeps the graphics card. On 72 made-up
    sentences, spoken by a computer with several accents, half of them with noise, it got 13% of the words wrong. Whisper's
    small English one got 20% wrong. It writes a sentence in under a second on 4 cores.
  - No model knows a made-up name. This one can be told some: with them it got half of the names right, and never wrote one
    that wasn't said. It's told the ones in the settings and the projects' names, but not the notes' parts. Those are often
    everyday words, like "Lamps", which it then heard everywhere.
  - It runs in a program of its own (`dogear-hear.exe`), so that a problem in it can't close the note box. It starts with the
    note box, loads the model when you first talk, and closes after 2 minutes, which frees its 0.8 GB of memory. Dogear and
    it talk in lines of JSON (`hear/src/lib.rs`).
  - The model is in `.speech`, beside the notes, and Dogear has its own copy of it, in the release `speech-1`: the one it was
    made from is replaced now and then under the same name. The Speech model workflow made it, and its checksum is in
    `speech_model.rs`. A new model needs a new release, like `speech-2`, as older versions of Dogear still download this one.
  - The setup has the program in it twice, once for each kind of install, which makes it about 18 MB larger.
  - `DOGEAR_HEAR_FILE` is a recording to use in place of the microphone, for trying things.

The front end is in `src`. `npm run tauri dev` runs the app, and
`npm run tauri build -- --debug --no-bundle` builds one that runs by itself.

## Next: the first version

**Everything is written. What's left is trying it in the real app,** and the game check at the top of "Not checked yet".

1. **The app's shell.** Done. The tray's menu hasn't been clicked through yet.
2. **Following the front window.** Look about three times a second. An app on the list: record it. Dogear's own windows:
   leave the recording as it is. Anything else, or paused: stop after about two seconds, which also forgets the recording.
   Keep the decision itself a plain function, with tests.
3. **The shortcut,** `Alt+Q` to start with, and changeable. If another app has it, say so in the notebook. When pressed:
   note the window in front, take the clip and the still *before* showing the note box, then show it.
4. **The note box.** Small, always on top, near the bottom left of the window it's about, with the folded corner. Shows a
   small picture and the project. Enter saves, Escape throws the note away, and both put the app back in front
   (`target::bring_back`). For an app that isn't on the list: ask to add it first, with a project name, and record nothing
   until the user says yes.
5. **Saving,** in this order, off the main thread: `Store::create` with the words, then `picture.png`, then `clip.mp4` and
   `frames/`, adding each to the note with `Store::change`. Name the frames by seconds before the shortcut
   (`01-9.6s-before.jpg`). If something fails, put why in `problem`.
6. **The notebook window,** as in `docs/look.jpg`. Notes grouped into Check this, With Claude, New and Fixed, with a project filter. A note shows
   its picture, the clip, what you said, and Claude's `fix`. Buttons by status:
   - New: **Copy for Claude** (copies a message with the path of `note.md`, and moves it to With Claude)
   - Check this: **Fixed** (its videos go to the Recycle Bin a week later) and **Still wrong** (asks what's still wrong, adds it to the note, and sends
     it back)
   - Any: open its folder, or delete it (to the Recycle Bin)

   Claude edits `note.json` from outside, so look for changes while the window is showing. A note that can't be read
   (`unreadable`) is shown, saying why.
7. **Settings** in the notebook: which apps are recorded (choose from the open ones), their projects, the shortcut and the
   clip's length. Always show what's being recorded now.

## Not checked yet

- The numbers in the small box with Feast of the Forgotten, whose side isn't built yet. On GitHub's Windows machine the test
  itself plays the app.
- One video for several notes through the real cloud copy. Bogdan set the copy up on 2026-12-25 with their own Cloudflare
  account, and Claude sent labels, 57 fixes and a test plan through its connector. Sharing a video was tried with
  Cloudflare's own program for running servers on a computer, with a stand-in for its API and for its storage's address, and
  with an AI that signs in as Claude does. On GitHub's Windows machine the real app sets it up, copies a project and deletes
  it, with the same stand-in.
- Turning the cloud copy off with a real Cloudflare account. Its server was replaced there on 2026-12-25, by an updated Dogear
  and by GitHub. The notes stayed after both, and Claude stayed signed in.
- An older Dogear stopping at something that only a newer server knows, on a real PC.
- Claude using Dogear over MCP in a real session on Bogdan's PC, from "check Dogear" to a note that's ready to check. In the
  cloud, Claude Code connected and listed the tools, without a session. On GitHub's Windows machine, a small program answers
  a note over MCP, and the real Claude Code is connected and disconnected with the buttons.
- Another AI tool than Claude Code, with the settings copied from Dogear.
- A real update from one published version to the next. GitHub's Windows machines install, update and uninstall the setup
  in every build, but nothing is published yet.
- The setup's window on a real PC, and installing for everyone, where Windows asks for an administrator.
- The frame rate of Feast of the Forgotten in numbers, with recording paused and on, and the packaged game.
- Pressing the shortcut twice in the real app, slowly and quickly.
- The view for checking notes on Bogdan's own notes. With made-up ones it worked on Windows: the video beside the After
  picture, going on to the next note and undoing Fixed and Still wrong.
- Videos going to the Recycle Bin a week after Fixed, on Windows. A whole note going there after 30 days is tried on GitHub's
  Windows machine.
- An After video in the real app: both videos starting together, and an MP4 that Claude made.
- Drawing on the picture in the real app: the note box growing and shrinking without a flicker, over a full-screen game too,
  and how long a 4K picture takes to save twice.
- The seconds after the shortcut, in the real app.
- A step with several places in Feast of the Forgotten, and one with a name. The game doesn't run commands yet, so for a name
  the button is **Copy spot** until it does.
- Go there with Feast of the Forgotten, also from the small box, and with the game in full screen. The game's side is
  built, and hasn't been tried in the running game either. On GitHub's Windows machine the test itself plays the app, with a
  small window that's minimized.
- How long a clip takes to save when the window changed its size in it, now that it resizes faster. It was about 20 seconds
  instead of 5, on Bogdan's PC.
- "Waiting for … to open" with Feast of the Forgotten, and closing it soon after a note with a video. GitHub's Windows
  machine tries both with a small window.
- Talking with a real voice and microphone: how well it hears Bogdan and the names in their game, whether the first word is
  lost, and how fast it is with the game running. GitHub's Windows machine downloads the model and gives it a recording of
  Windows' own voice.
- A PC without a microphone, or where Windows doesn't let apps use it, and pulling it out while you talk.
- Apps run as administrator.
- The tray's menu: Open notebook, Pause recording (and its tick) and Quit.
- Following the front window in the real app: recording starts, moves to another app on the list, and stops after two
  seconds elsewhere.
- A shortcut that another app already has.
- Two shortcuts: both opening the note box, switching with the other one, and choosing one that's already in use.
- The note box: ready to type in as soon as it shows, over a full-screen game too, see-through behind the folded corner,
  and the app back in front after Enter and Escape.
- Where the note box goes with two screens, and with screens scaled differently.
- The small box changing its height from step to step over a full-screen game. GitHub's Windows machine tries it over a small
  window.
- Opening again on a second screen, with two scales, after an update, and with that screen off. GitHub's Windows machine
  has one screen: there it opens where it was, also maximized and after an update.
- The notebook's own title bar: dragging it, its buttons, and resizing the window by its edges.
- Dragging the window by Dogear's name.
- Claude labelling a whole list of real notes: whether it keeps to a few parts, and whether they're the ones Bogdan would use.
- Choosing and naming a project in the real app, and adding a finished game beside its editor.
- Test plans in the real app, beyond what GitHub's Windows machine does: Alt+A over a full-screen game, the game back in
  front after a command is copied, and a plan that an agent writes while Dogear is open.
- A plan with `Ask:`, `If no:` and `Commit:` from a real AI, and whether it writes them without being told to. The same goes
  for the words on a plan's first page.
- A step's command on Bogdan's PC: `git pull`, the game's build and its errors, choosing the folder in Windows' own window,
  and the line over a full-screen game when it ends. GitHub's Windows machine tries small commands.
- The front end in Edge's WebView. It was looked at in Chromium, with made-up answers from the app.

## Checking from Linux

The code is for Windows only, but most checks run on Linux with `gcc-mingw-w64-x86-64`, `wine`, and
`rustup target add x86_64-pc-windows-gnu`. From `src-tauri`:

- `cargo clippy --all-targets --target x86_64-pc-windows-gnu -- -D warnings`
- `cargo test --target x86_64-pc-windows-gnu`, with `CARGO_TARGET_X86_64_PC_WINDOWS_GNU_RUNNER=wine`, a display (`xvfb-run`
  will do), and `WebView2Loader.dll` copied from `target/x86_64-pc-windows-gnu/debug` into its `deps` folder. If Wine
  stops with "free(): invalid pointer", start it with few environment variables (`env -i`), and `LANG=C.UTF-8` among them.

The cloud copy can be tested there completely, with Node and `rustup target add wasm32-wasip1`: `npm run cloud:build`, then
`npx vitest run cloud` for the server, and `cargo test -p dogear-copy` for the copying.

The program that listens isn't in the workspace. `node tools/hear.mjs check x86_64-unknown-linux-gnu` checks it, and with
`build` it can be tried with `DOGEAR_HEAR_FILE`, from the folder with the model. What's for the microphone is only compiled for
Windows, with Microsoft's compiler.

The app itself doesn't start there: it needs WebView2. `dogear.exe mcp` does, with a `coremessaging.dll` beside it that has a
`CreateDispatcherQueueController`: Wine has none, and any function with that name will do.

## Later

- A line that stays on the screen with the step you're on, while you play.
- The game running a step's commands by itself.
- Add-ons for Tributary and MATHOM: the version, which screen is open, recent errors.
- macOS and Linux.
