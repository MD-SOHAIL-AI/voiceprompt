# VoicePrompt 2.0

A new app to look at and to talk to: 32 living themes, a new logo, a floating
window that moves with your voice, and features that save you typing.

## Update your app

Open **Settings → App → Check for updates**, choose **Update now**, then select
**Restart to update**. New installations use **VoicePrompt-Setup-2.0.0-x64.exe**
from this release. Your settings, chosen model, history, dictionary, tasks,
timers, alarms and downloaded models are kept.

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

## What is new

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

The release checks run on hosted Windows computers and include the packaged app,
an upgrade from 0.8.0 and a return to it. They have no microphone, keyboard or
graphics processor, so the look and speed of the scenes on real AMD, Intel or NVIDIA
graphics, Esc on a physical keyboard, and mixed display scales are unverified. See
the [release record](release-acceptance-2.0.0.md).

Windows binaries remain **unsigned by a Windows publisher** and may show a
SmartScreen warning. The app still verifies the update signature, installer size
and SHA-256 before installing.

## Going back

Version 0.8.0 stays available on the releases page and reads the same settings and
data. It ignores the new text options, shortcuts and styles.
