# VoicePrompt 2.0

A new app to look at and to talk to, and a much lighter one. This update brings a
whole redesign together with less memory for the app and its speech models, and a
very small model for low-end laptops. Its full version number is 2.0.1.

## Update your app

Open **Settings → App → Check for updates**, choose **Update now**, then select
**Restart to update**. New installations use **VoicePrompt-Setup-2.0.1-x64.exe**
from this release. Your settings, chosen model, history, dictionary, tasks,
timers, alarms and downloaded models are kept.

## Lighter, for laptops with 8 GB or less

- **Nemotron** opens its model file in place instead of copying all of it into
  memory. On the processor it settles at about 660 MB instead of 975 MB, and only
  135 MB of that is its own. Windows can reuse the rest when another app needs room. In
  our tests it also finished about 20% sooner and made fewer mistakes.
  Its new 22 MB engine downloads once, the first time the model is prepared after the
  update. The model itself is not downloaded again.
- **Cohere Transcribe 2 Nano** gives back what only loading needed. It settles at about
  300 MB, with the same accuracy and speed.
- **A closed window takes nothing.** One minute after you close VoicePrompt to the
  tray, its window is taken down completely. The floating window, the hotkey and
  reminders stay. Opening it again shows the page you left. A window with unsaved
  changes, or minimized, is left alone.
- **The engine behind the app** reserves about 40 MB instead of 145 MB. The whole app, without
  a speech model, now reserves about 195 MB with its window open and 155 MB in the tray.
  Version 0.8.0 reserved about 285 MB either way.
- **A new small model, Parakeet 110M**, in **Settings → Models**: a 135 MB download
  that peaks at about 270 MB of memory. It is the lightest and fastest model here. It
  makes more mistakes than Nemotron and Nano, so choose it when memory matters most.
  English only.

The model you use now stays selected.

## The new look

- **Rift** is the new main look. Two dark doors stand ajar, and when you talk they
  open into light. Your words appear in it, and your voice moves the rays.
- **32 themes**, each with its own moving scene, type and floating window: Deck,
  Aurora, Tide, Ember, Eclipse, Vinyl, Monsoon, Kolam, Bloom, Ink, Metro, Orbit,
  Nebula, Singularity, Lunar, Helix, Culture, Cymatic, Magnet, Warp, Holo,
  Reactor, Skyline, Neural, Latent, Circuit, Terminal, Pixel, Mixtape, Sunset and
  Seventies. Choose one in **Settings → Look**.
- **The floating window can have a theme of its own**, and a pair of themes can
  follow light and dark in Windows.
- **Motion that reports something.** Scenes answer your voice, words settle in as
  they are heard, and screens slide open like a door. Everything stops when you
  do, and one switch keeps the whole app still.
- **A new logo:** light falling through the open doors, in five rays.
- **Home, History, Timers and Settings** are the four places, on Ctrl+1 to Ctrl+4.

## New features

- **Voice shortcuts.** Say a phrase on its own, like "my address", and VoicePrompt
  types the text you saved for it.
- **A writing style for each kind of app.** Code tools, chats, email and everything
  else can each get your words as you said them, relaxed, on one line, or as full
  sentences. Your exact words stay one click away.
- **Ask VoicePrompt itself.** With its window in front, say "add a task, send the
  report tomorrow at 5 pm", "start a 25 minute timer", "set an alarm for 7 30 am"
  or "open history". Undo takes it back. In any other app, the same words are only
  dictation.
- **Fix** corrects your last text, copies it, and can teach your dictionary the
  right word for next time.
- **Your words while you talk**, with the Moonshine, Parakeet and Nemotron models.
- **See where your text goes** before you finish, and in History afterwards.
- Press **Esc** while recording to cancel. Nothing is pasted, and the key does not
  reach the app you are in.
- **Leave out "um", "uh" and "hmm"**, and **say "new line"** to break the text.
- The home screen counts today's words and the minutes they saved.
- The tray icon opens the app with one click, and its menu can copy your last
  transcript.

Shortcuts, styles and text clean-up are off until you set them up. All of it runs
on your computer.

## What is fixed

- Clicking the pill while recording opened its panel and took the cursor away, so
  the text could not be pasted.
- Saving any setting reloaded a resting speech model into memory. Now only a
  change to the model or the microphone prepares anything, and changing the
  microphone leaves the model alone.
- A dictionary entry with a backslash stopped every dictation, and entries such as
  "c++" never matched.
- Dictionary entries you deleted came back after a restart.
- On first run, choosing a microphone showed an error about a model you had not
  downloaded.
- A failed settings save made a working microphone and model unavailable.
- The app sent its whole planner to the window twice a second, even when idle.
  Now it sends only changes. A window hidden in the tray no longer draws.
- Closing the app to the tray could leave the keyboard on the pill, so the next
  dictation had nowhere to go.
- On a second display, the pill jumped back to the first one.
- The microphone setting was a text field where a typing mistake broke recording.
  It is a list now.
- Opening the app from the tray left a minimized window minimized.
- The interface can reach only the engine commands it needs.
- The app name History shows is the only thing kept about the app you dictated into.

## Validation limits

The release checks run on hosted Windows computers and include the packaged app, an
upgrade from 0.8.0 and a return to it. They have no microphone, keyboard or graphics
processor. So Nemotron's new engine and the moving scenes on real AMD, Intel or NVIDIA
graphics, Esc on a physical keyboard, physical microphones and mixed display scales are
unverified. If graphics processing fails, choose the processor in **Settings → Voice →
Advanced speech settings**. See the [release record](release-acceptance-2.0.1.md).

Windows binaries remain **unsigned by a Windows publisher** and may show a
SmartScreen warning. The app still verifies the update signature, installer size
and SHA-256 before installing.

## Going back

Version 0.8.0 stays available on the releases page and reads the same settings and
data. It ignores the new text options, shortcuts and styles, and it does not know
Parakeet 110M, so choose another model before you go back.
