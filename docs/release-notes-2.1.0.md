# VoicePrompt 2.1

Less memory for the app and its speech models, with the same accuracy and speed or
better, and a new, very small model for low-end laptops.

## Update your app

Open **Settings → App → Check for updates**, choose **Update now**, then select
**Restart to update**. New installations use **VoicePrompt-Setup-2.1.0-x64.exe**
from this release. Your settings, chosen model, history, dictionary, tasks,
timers, alarms and downloaded models are kept.

If you use Nemotron, VoicePrompt downloads its new 22 MB engine once, the first time
it prepares the model after the update. The model itself is not downloaded again.

## Lighter

- **Nemotron** opens its model file in place instead of copying all of it into
  memory. It needs about a third less on the processor, and most of what is left
  Windows can take back when another app needs it. In our tests it also finished
  sooner and made fewer mistakes.
- **Every model on this engine, and Cohere Transcribe 2 Nano,** gives back what only
  loading needed before you start to dictate.
- **A closed window takes nothing.** One minute after you close VoicePrompt to the
  tray, its window is taken down completely. The floating window, the hotkey and
  reminders stay. Opening it again shows the page you left. A window with unsaved
  changes, or minimized, is left alone.
- **The engine behind the app** loads fewer libraries when it starts.

## New

- **Parakeet 110M** in **Settings → Models**: a 135 MB download that peaks at about
  320 MB of memory, for laptops with 4 to 8 GB. It is the lightest and fastest model
  here. It makes more mistakes than Nemotron and Nano, so choose it when memory
  matters most. English only.

The model you use now stays selected.

## Validation limits

The release checks run on hosted Windows computers and include the packaged app,
upgrades from 0.8.0 and 2.0.0 and a return to them. They have no microphone, keyboard
or graphics processor, so Nemotron's new engine on real AMD, Intel or NVIDIA graphics is
unverified, as are physical microphones. If graphics processing fails, choose the
processor in **Settings → Voice**. See the
[release record](release-acceptance-2.1.0.md).

Windows binaries remain **unsigned by a Windows publisher** and may show a
SmartScreen warning. The app still verifies the update signature, installer size
and SHA-256 before installing.

## Going back

Version 2.0.0 reads the same settings and data. It does not know Parakeet 110M, so
choose another model before you go back.
