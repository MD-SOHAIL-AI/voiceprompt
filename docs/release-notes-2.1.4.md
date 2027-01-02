# VoicePrompt 2.1.4

The floating window is sharp now, and it moves evenly while you speak.

## Update your app

Open **Settings → App → Check for updates**, choose **Update now**, then select
**Restart to update**. New installations use **VoicePrompt-Setup-2.1.4-x64.exe**
from this release. Your settings, chosen model, history, dictionary, tasks,
timers, alarms and downloaded models are kept.

## Fixed in the floating window

- **The drop is smooth in every theme.** 2.1.3 drew it live with one sample for each pixel, and
  fine lines like the ring of Singularity broke into dots. Each drop is now a picture drawn
  ahead of time with 64 samples for each pixel.
- **The line moves evenly while you speak.** 2.1.3 moved on whenever the engine reported how
  loud you are, which was up to 16 times a second and never regular. The line now plays your
  voice at a steady speed, as often as your screen shows a new picture.
- **A quiet microphone fills the line too.** Many laptop microphones hear you so softly that the
  line stayed almost flat. Its height now follows the loudest of your last words. This is only
  the picture: the sound that becomes your text is the same as before.
- **No flicker when you start to speak.** The window no longer starts a graphics scene for each
  dictation, and it leaves the graphics card to the speech model.
- **Strands and edges sit on whole pixels** at every screen scale, so none of them is soft.

## What is different

The drop no longer plays the theme's scene while you speak. It lights up when your voice
reaches it. The scene in the large window is as it was.

## Validation limits

See the [release record](release-acceptance-2.1.4.md).

Windows binaries remain **unsigned by a Windows publisher** and may show a
SmartScreen warning. The app still verifies the update signature, installer size
and SHA-256 before installing.

## Going back

VoicePrompt 2.1.3 stays available on the releases page and reads the same data.
