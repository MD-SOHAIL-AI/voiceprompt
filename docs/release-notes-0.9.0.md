# VoicePrompt 0.9.0

A complete redesign: every screen, the logo and the floating window are new, and
dictation got more comfortable and more reliable.

## Update your app

Open **Settings → Check for updates**, choose **Update now**, then select
**Restart to update**. New installations use **VoicePrompt-Setup-0.9.0-x64.exe**
from this release. Your settings, chosen model, history, dictionary, tasks,
timers, alarms and downloaded models are kept.

## The new look

- **Dictation** is one large stage that lights up while you speak. Your voice
  moves the bars, and the status word widens with it.
- **The floating pill** shows your voice, the time and a cancel button while you
  record. If the text could not be pasted, Paste and Copy are right on the pill.
  Reminders open with Dismiss and Snooze.
- **A new logo**, drawn from the same voice bars, in the window, the tray, the
  taskbar and the installer.
- **Umbra** is the new default theme. Black, Forest, Graphite, Ocean, Lavender and
  Sand are redrawn, each in light and dark. If you had chosen a colour theme, you
  keep it.
- **Settings** has six short tabs, and setup is three steps: microphone, model,
  first words.

## What is new

- Press **Esc** while recording to cancel. Nothing is pasted, and the key does not
  reach the app you are in.
- **Leave out "um", "uh" and "hmm"**, and **say "new line"** to break the text.
  Both are in **Settings → Text** and off until you turn them on.
- The Dictation page counts today's words. Only three numbers are stored, on this
  computer.
- The tray icon opens the app with one click, and its menu can copy your last
  transcript.
- History is grouped by day and shows new dictations as you make them.
- Ctrl+1 to Ctrl+7 switch pages.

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

## Validation limits

The release checks run on hosted Windows computers and include the packaged app,
an upgrade from 0.8.0 and a return to it. They have no microphone, keyboard or
graphics processor, so the look and speed of the pill on real AMD, Intel or NVIDIA
graphics, Esc on a physical keyboard, and mixed display scales are unverified. See
the [release record](release-acceptance-0.9.0.md).

Windows binaries remain **unsigned by a Windows publisher** and may show a
SmartScreen warning. The app still verifies the update signature, installer size
and SHA-256 before installing.

## Going back

Version 0.8.0 stays available on the releases page and reads the same settings and
data. It ignores the two new text options.
