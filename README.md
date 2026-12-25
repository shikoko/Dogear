<p align="center">
  <img src="docs/images/hero.webp" alt="Dogear: mark what's wrong in any app, the moment you see it. Beside it, a game with Dogear's small note box over it: a picture of the game, its last ten seconds in small pictures, and the note 'The bench is blocking the door'.">
</p>

<p align="center">
  <a href="#see-it-work"><b>See it work</b></a> ·
  <a href="#what-it-records"><b>What it records</b></a> ·
  <a href="#what-claude-gets"><b>What Claude gets</b></a> ·
  <a href="#install"><b>Install</b></a> ·
  <a href="#build-from-source"><b>Build from source</b></a>
</p>

You see something wrong in an app you're making. Seeing it takes a second, and explaining it to Claude takes minutes. With
Dogear you press a shortcut, type what's wrong and carry on. Claude gets what you saw, and once it's fixed, you compare
before and after.

It works with any app on Windows, like a game, a website in your browser or a drawing app. The app doesn't have to be
changed for it.

> [!NOTE]
> **Dogear is new.** There are only betas so far, and it's only been tried on Windows 11. Expect mistakes, and things that
> change from one week to the next.

## See it work

<p align="center">
  <img src="docs/images/make-a-note.webp" alt="Someone walks through a game and stops at a bench in front of a door. Alt+Q opens the note box, and Alt+Q again adds the video. They type 'The bench is blocking the door' and press Enter, and the game goes on. Then the note is in Dogear, and Copy for Claude copies it.">
</p>

1. **Press Alt+Q** when you see something wrong. Press it again to keep the video too.
2. **Type what's wrong** and press Enter. You're back in the app.
3. **Copy it for Claude** when you're ready, and paste it.

Dogear opens on what's next, like a fix to look at, new notes for Claude, or a test plan that's half done.

<p align="center">
  <img src="docs/images/home.webp" alt="Dogear's first page. A large picture of the game, with the note 'The lamp shines through the wall', what Claude changed, and the button Check it. Under it are a test plan with 7 of 13 steps done, 2 new notes, 1 note with Claude, and 25 fixed in the last 7 days.">
</p>

### Draw on the picture

<p align="center">
  <img src="docs/images/draw-on-it.webp" width="78%" alt="The note box, made large. On the picture of a game, a yellow circle is around the lit wall of a house, and an arrow points at the lamp beside it. Under the picture are the note 'The lamp shines through the wall' and the tools Circle and Arrow.">
</p>

When words aren't enough, click the picture in the note box. It opens large, and you drag on it to draw circles and arrows.
Then type, and press Enter as always. Claude gets the picture with your drawing and without it.

### Or just say it

<img align="right" width="44%" src="docs/images/talk.webp" alt="The note box while you talk. Beside a picture of a game it says 'Listening', and under that your voice shows as a row of little yellow lights. At the bottom: let go of Tab to write it down, or press Esc.">

Hold **Tab** in the note box, say what's wrong, and let go. Your words are there to change or save, and you can talk while you
draw. Dogear writes them down on your PC, in English, for free, and without the graphics card, which your game keeps. Turn it on in
the settings, under **Making a note**: it downloads 473 MB, once. There you can also give it the names it can't know, like
a dog's in your game.

<br clear="all">

### All your notes in one place

<p align="center">
  <img src="docs/images/notebook.webp" alt="Dogear's notes, grouped into Check this, With Claude, New and Fixed. The open one shows a large picture of the game, eight small ones from the seconds before, the app, the time, the build, the place, the weather and the position, and the button Copy for Claude. Over the notes are the buttons Filter and By status.">
</p>

Each note has a picture of the window. With a video, you can also look through the seconds before you pressed the
shortcut. **Hide drawing** shows the picture without what you drew on it. The place, the position and the build are there if
the app [tells Dogear about them](docs/telling-dogear.md). Copy one note for Claude, or all the new ones at once.

Claude labels each note with its kind, like look, movement or speed, and the part of your app it's about. **Filter** shows
only the ones you want, and the button beside it puts them in groups and in order. You can also use what the app says, like
the place or the version. A label isn't right? Change it, and Claude leaves it alone.

Left something out? Change what you typed, or add to it. If Claude has the note already, Dogear reminds you to copy it again.

### You decide when it's fixed

<p align="center">
  <img src="docs/images/check-this.webp" alt="A note that Claude fixed. Before, the bench blocks the door. After, it's under the window. Above them are the branch and what to do first: pull, build, restart the game. Below them are what Claude changed, and the buttons Fixed and Still wrong.">
</p>

Claude writes what it changed and what you have to do before you see it. It's also asked for a picture or a video of the fix,
which you see beside yours. To look for yourself, **Go there** puts you back where you made the note, if the app
[can do that](docs/telling-dogear.md#go-there). Then you choose:

- **Fixed** closes the note. After 30 days it goes to the Recycle Bin by itself.
- **Still wrong** asks what's wrong now, and copies the note for Claude again, with everything that was already tried.

### Go through a test plan

When Claude builds something, it often gives you a list of things to try. Paste the list into Dogear, or have Claude save it
there by itself ([how to write one](docs/test-plans.md)). **Alt+A** shows the step you're on, over your app. Press Enter when
it works, W to say what's wrong, or 1 to copy the step's command. If your app
[can do that](docs/telling-dogear.md#running-a-command), 1 runs the command in it right away, and so does a click on it in
the notebook. If a step has places to go to, each has **Go there** too, and T takes you to the next one. When you're done, one
button copies how it went.

A step can also have a command that Dogear runs for you, like the one that builds your app. You see all of it first, and it
only runs when you press **Run**. Claude gets what it printed with your results, so you never have to copy a build error.

### See how it's going

<p align="center">
  <img src="docs/images/statistics.webp" alt="The statistics: 104 notes fixed in 30 days, 77% of them the first time, and 2 hours 37 minutes from note to fixed. A calendar has a green light for each day of the last year, brighter when more was fixed. Under it are how many tries the notes took, where the time went, and the records.">
</p>

How many notes got fixed, how many of them the first time, and how long it took. Notes that are deleted still count. Dogear only
keeps a few dates and numbers of those, and none of your words or pictures.

## What it records

<img align="right" width="44%" src="docs/images/not-listed.webp" alt="The note box for an app that isn't on the list: 'Record paintbox.exe? It isn't on your list, so nothing has been recorded.'">

- **Only the apps you add.** Dogear never records the whole screen. If you press the shortcut in another app, it asks
  first.
- **Only the last seconds.** They're kept in memory while the app is in front, and thrown away unless you make a note.
- **Only on your PC.** Notes are files in your own folder, and Dogear doesn't send them anywhere, unless you turn on
  [the cloud copy](#read-them-from-anywhere) for a project. Otherwise it only goes online to ask GitHub for new versions,
  which you can turn off, and to download what it needs to [listen to you](#or-just-say-it), once you turn that on.
- **Your voice only while you hold the key.** It's written down on your PC, and isn't kept.

You can pause it at any time, in its window or from its icon by the clock.

<br clear="all">

<p align="center">
  <img src="docs/images/settings.webp" alt="Dogear's settings: the apps it may record, with the one that's being recorded now. Beside them, a page each for making a note, your AI, the cloud copy and updates.">
</p>

## What Claude gets

**Copy for Claude** copies a message like this one:

```text
Please fix this, which I noted with Dogear:

"The bench is blocking the door"
C:\Users\you\Dogear\Lantern Town\2026-03-12 164200 the-bench-is-blocking-the-door\note.md

Start with that file: note.md says where the pictures are and what to do when it's fixed.
```

Paste it to a Claude that can open files on your PC, like Claude Code. In the note's folder it finds:

| File | What it is |
| --- | --- |
| `note.md` | What you typed, where it was, and how to answer |
| `note.json` | The same for Dogear. Claude writes here what it changed |
| `picture.png` | The window when you pressed the shortcut |
| `marked.png` | The same picture with your circles and arrows, if you drew any. `note.md` also says in words where they are |
| `clip.mp4` | The video: the 10 seconds before, and the 3 after |
| `frames` | Pictures from the video, because Claude can't watch it |

### Let your AI read the notes itself

Connect your AI once, and there's nothing left to copy. Open Dogear's settings, go to **Your AI** and choose **Connect
Claude Code**, whether you use it in the Claude app or in a terminal. Then start a new session and say "check Dogear".
Claude reads your new notes, and each fix comes back to you under **Check this**. It can also send you a test plan, and read
how it went.

- **It works with other AI tools too,** if they take MCP servers. **Copy the settings** gives you what to paste into theirs.
  Dogear explains itself to them.
- **It costs nothing extra.** Your AI reads the notes on the plan you already have, and Dogear needs no key.
- **Dogear itself sends nothing.** Your AI starts it on your PC, even while its window is closed. What your AI reads becomes
  part of your conversation with it.
- **Only you can mark a note as fixed.**

### Read them from anywhere

Claude can also read and answer your notes in the cloud and on your phone, while your PC is off. For that, Dogear keeps a
private copy of the projects you choose in your own Cloudflare account, which is free up to 10 GB. It's off until you set it
up in the settings, under **Cloud copy**. [Reading your notes from anywhere](docs/cloud-copy.md) says how, and what leaves
your PC.

### Tell Claude more

An app can also tell Dogear where you were in it, its git branch and the end of its log, and Claude gets those too.
[Telling Dogear where you are](docs/telling-dogear.md) says how. No app has to.

## Install

1. Open the [releases](https://github.com/shikoko/Dogear/releases) and choose the newest one.
2. Download `x64-setup.exe`, or `arm64-setup.exe` for Windows on ARM, and open it. Windows may warn that it doesn't know the
   setup, as it isn't signed with a certificate yet: choose **More info**, then **Run anyway**.
3. Go to the app you want to make notes in and press **Alt+Q**. Dogear asks for a project name, and adds the app.
   Give two programs of the same app the same name, and their notes stay together. You can rename the project later, with the
   pencil at the top left.

Dogear looks for a new version every six hours, and installs it when you restart or quit it. A beta gets the next betas. You
can change both in the settings. Uninstalling Dogear leaves your notes and settings where they are, and deletes what it
downloaded to listen to you.

### Shortcuts

| Keys | What they do |
| --- | --- |
| **Alt+Q** | Make a note. Again, add the video. You can choose other keys, or give the video its own |
| **Enter**, **Esc** | Save the note, or throw it away. While you draw, Esc goes back to the small box |
| **Tab** | In the note box, hold it and talk, once that's turned on. Esc forgets what you're saying, and keeps the note |
| **F**, **W** | In **Check this**: Fixed, Still wrong |
| **←**, **→** | The note before, the note after |
| **Space** | Play or pause the videos |
| **Ctrl+Z** | Take back your last circle or arrow, or in **Check this** your last answer |

## Build from source

You need Windows, [Node.js](https://nodejs.org) 22, [Rust](https://rustup.rs) and
[what Tauri needs](https://v2.tauri.app/start/prerequisites/). Then:

```powershell
npm install
npm run tauri dev
```

To keep your own notes out of it, set `DOGEAR_HOME` to another folder first.

- [The plan](docs/plan.md) says how it's made, what's done and what hasn't been checked yet.
- [Betas and releases](docs/releasing.md) says how they're built.
- [CLAUDE.md](CLAUDE.md) has the rules for working on it, and the checks to run.

To try only the recording, run `cargo run --example probe` in `src-tauri`. It lists the open windows. With
`-- "part of a window's title" some-folder 5` after it, it records that window for 5 seconds into `some-folder`.

The pictures here are of a made-up game and made-up notes. `npm run build`, then `node docs/images/source/take.mjs`, takes
them again from the app as it is. It needs [ffmpeg](https://ffmpeg.org).

## Licence

[MIT](LICENSE)

This software is based in part on the work of the Independent JPEG Group. The app uses
[Google Sans](https://fonts.google.com/specimen/Google+Sans) and [JetBrains Mono](https://www.jetbrains.com/lp/mono/), both
under the [SIL Open Font License 1.1](https://openfontlicense.org).

What writes down your voice is NVIDIA's [Parakeet TDT 0.6B v2](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v2), under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), made smaller by the
[sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) project. Dogear runs it with sherpa-onnx, under the
[Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0), and [ONNX Runtime](https://onnxruntime.ai), under the MIT
license.
