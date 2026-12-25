# Telling Dogear where you are

Dogear works with any app as it is. An app can also tell it more, and then each note keeps what the app said at the moment
the shortcut was pressed: the level, the position, the camera, the git branch and the end of the log. It can also take you
back to where you made a note, and run the commands of a test plan for you.

## What the app does

While it runs, it keeps one small JSON file up to date:

    %USERPROFILE%\Dogear\.live\<its process id>.json

- **The place never changes.** It's in the signed-in user's own folder, even if the notes are kept somewhere else. Ask
  Windows for that folder.
- **Twice a second** is enough. Dogear ignores a file that hasn't been written for 10 seconds, so write it even when nothing
  changed.
- **Write it whole:** write to another name in the same folder, then move it over the old one.
- **Write it as UTF-8.** Paths can have spaces and any letters in them.
- **Only if `%USERPROFILE%\Dogear` exists.** Dogear makes it when it starts. Make `.live` inside it if it isn't there.
- **Delete it** when the app closes.
- If anything fails, carry on without it.

If something in it can't be read, the note is still saved, and says what's missing and why. Dogear reads the paths again for
every note, so the app can be moved.

## What's in it

Everything is optional. The file can be up to 64 KB. With `version`, `commit` or `builtAt`, Claude is asked to check
whether the problem was already fixed in a newer build before changing anything.

| Name | What it is |
| --- | --- |
| `log` | The full path of the log this process writes. Dogear keeps its last 300 lines in the note, as `log.txt` |
| `folder` | The full path of the project's folder, or one inside it. Dogear reads which git branch it's on |
| `version` | The version of the running build, as text in the app's own way of writing it, like `0.4.12` |
| `commit` | The full hash of the commit the running build was made from, not where the branch is now |
| `builtAt` | When that build was made, with the time zone, like `2026-12-24T17:40:00+02:00` |
| `area` | The name of the place you're in, as a person would say it, like `Harbour` |
| `level` | The level, map or page that's open |
| `position` | Where that is, as `x`, `y` and `z` |
| `goThere` | The command that brings you back here, as you'd type it in the app's own console. One line |
| `takesYouThere` | `true` if the app can take you back by itself, as described below |
| `went` | How that went the last time |
| `runsCommands` | The first words of the commands that the app runs for you, like `["day", "shop"]`, as described below |
| `ran` | How the last one went |
| `lookingAt` | What you're looking at. Dogear shows its `name`, like `Street lamp` |
| `weather` | In a word, like `rain` |
| `timeOfDay` | The time in the game, like `18:40` |
| `framesPerSecond` | How many pictures the app draws in a second |
| `longestFrameMs` | The longest one of the last 10 seconds, in milliseconds. A stutter is over by the time you press the shortcut |
| Anything else | Kept in the note as it is, under `place`, and shown to Claude |

With `version`, Claude can say which version has a fix, and Dogear warns when the running one is older. It can only compare
versions made of numbers and dots. For any others it shows both.

The open note shows most of this. The notebook can also filter the notes by it, and put them in groups. That works for
anything else that's a short text too, or that has a short `name`. Write the same thing the same way each time, because each
spelling is a group of its own. Leave out what isn't known. In a menu, for example, there's no `goThere`.

A game could say:

```json
{
  "log": "D:\\Projects\\my-game\\Saved\\Logs\\MyGame.log",
  "folder": "D:\\Projects\\my-game",
  "version": "0.4.12",
  "commit": "3f9c2b7e1d4a5068b9c7d2e1f0a3b4c5d6e7f809",
  "builtAt": "2026-12-24T17:40:00+02:00",
  "area": "Harbour",
  "level": "Town",
  "position": { "x": 1204.5, "y": -310.0, "z": 92.1 },
  "camera": { "x": 1204.5, "y": -310.0, "z": 156.1, "pitch": -4.0, "yaw": 87.5, "roll": 0.0 },
  "goThere": "go 1204.5 -310 92.1 87.5 -4",
  "takesYouThere": true,
  "runsCommands": ["day", "weather", "shop"],
  "lookingAt": { "name": "Street lamp" },
  "timeOfDay": "18:40",
  "weather": "rain",
  "framesPerSecond": 61.7,
  "longestFrameMs": 48
}
```

## Go there

A note can have the button **Go there**, which puts you back where you made it. It's for checking a fix without looking
for the spot again. A step of a test plan has it too, if it checks a note or has a place of its own (`There:` in
`test-plans.md`). Only you can press it. An AI can't, and there's no MCP tool for it.

The button only shows while an app is running whose live file says `takesYouThere`. Otherwise a note with `goThere` has the
button **Copy spot**, and you paste the command in the app's console. With `takesYouThere`, the app does it by itself:

1. You press the button, and Dogear writes a file beside the live file:

       %USERPROFILE%\Dogear\.live\<the app's process id>.go.json

   ```json
   { "id": "1766662545123", "place": { "goThere": "go 1204.5 -310 92.1 87.5 -4", "position": { "x": 1204.5, "y": -310.0, "z": 92.1 } } }
   ```

   `place` is everything the app said when the note was made, apart from what it does for you and how that went. For the
   place of a step it only has `goThere`, like `{ "goThere": "go 1204.5 -310 92.1 87.5 -4" }`. So the numbers have to be read
   from that if there's no `position`, and what isn't in it stays as it is.
2. The app looks for that file twice a second, reads it and deletes it. If the file is more than 10 seconds old, it only
   deletes it.
3. The app takes you there. It can bring back more of what `place` says, like the weather. Leave out what would change
   something you've saved.
4. The app adds how it went to its live file, and leaves it there until the next time:

   ```json
   "went": { "id": "1766662545123", "problem": "" }
   ```

   `id` is the one it was given. If it couldn't, `problem` says why in a short sentence, like `You're in the main menu.` or
   `The game is still loading.` Dogear shows any text that's there as it is, up to 200 characters.
5. Dogear puts the app in front. If a step has more to do, the small box stays over the app and keeps the keyboard, so
   it has to work while the app isn't in front.

Dogear waits 5 seconds for the answer. Then it deletes its file, and says that the app didn't answer. So answer as soon as
you've moved, and don't wait until everything around has loaded.

**Use the values in the file, and never run its text.** Read the numbers, also the ones in `goThere`, check that they're
numbers, and call the app's own code with them. Any program on the computer can write that file, so a command in it could be
anything. Leave all of this out of the builds that other people get.

**A place can have a name instead,** like `go baker`, for someone who walks around. The app gets that as a command, in the way
that's described below, and finds them where they are at that moment. For that it has to have `go` in its `runsCommands`. If it
doesn't, the button is **Copy spot**.

## Running a command

A step of a test plan can have commands for the app's own console, like `day 14:30`. In the small box, each has a number, and
in the notebook, each is a button. Pressing it copies the command, and you paste it in the console. If the app says that it
runs the command, pressing it runs it in the app instead. The small box or the notebook stays where it is, so you can go on
with the next one. Only you can press one. An AI can't, and there's no MCP tool for it.

The app says so with `runsCommands` in its live file: the first word of each command that it runs. With `["day", "shop"]`,
`day 14:30` and `shop open` run, and everything else is copied. Capital letters make no difference. Leave `runsCommands` out
while the app can't run any, like before the game has started, and Dogear copies them all. The rest works as with **Go
there**, with other files:

1. You press the number or the button, and Dogear writes a file beside the live file:

       %USERPROFILE%\Dogear\.live\<the app's process id>.run.json

   ```json
   { "id": "1766662545123", "command": "day 14:30" }
   ```
2. The app looks for that file twice a second, reads it and deletes it. If the file is more than 10 seconds old, it only
   deletes it.
3. The app runs the command. The small box or the notebook has the keyboard meanwhile, so it has to work while the app
   isn't in front.
4. The app adds how it went to its live file, and leaves it there until the next time:

   ```json
   "ran": { "id": "1766662545123", "problem": "" }
   ```

   `id` is the one it was given. If it couldn't, `problem` says why in a short sentence, like `You're in the main menu.` or
   `There's no time 27:00.` Dogear shows it.

Dogear waits 5 seconds for the answer. Then it deletes its file, and says that the app didn't answer. So answer as soon as the
command has started, and don't wait until all of its work is done. Dogear asks for one command at a time.

**Only run commands from a list of your own.** Any program on the computer can write that file. So never give its text to the
engine's console, a terminal or anything else that runs whatever it's given. Split it into words and look the first one up in
the list that `runsCommands` is made from. Check the rest as you'd check what someone typed, and call the app's own code. Leave
out commands that delete something, open files or close the app. Leave all of this out of the builds that other people get.
