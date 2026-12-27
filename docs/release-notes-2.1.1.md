# VoicePrompt 2.1.1

The window comes back after you minimize it, and it no longer looks zoomed in.

## Update your app

Open **Settings → App → Check for updates**, choose **Update now**, then select
**Restart to update**. New installations use **VoicePrompt-Setup-2.1.1-x64.exe**
from this release. Your settings, chosen model, history, dictionary, tasks,
timers, alarms and downloaded models are kept.

## Fixed

- **An empty window after minimizing.** The window could come back as one flat colour
  with no buttons. VoicePrompt now tells Windows' web view when the window leaves and
  returns, and asks it to draw everything again.
- **No more dead ends.** If one part of a page fails, or Windows takes a page's process
  because memory ran out, the window starts again by itself. If it can't, it says so and
  gives you a way back. Dictation keeps working either way.
- The page is no longer moved out of memory the moment you close the window, which could
  leave it empty for a while on a full computer.
- A moving scene that lost its graphics tries again when you come back.

## The right size

- 2.1 drew everything up to 1.7 times larger on a big window. Words and buttons now keep
  their normal size, and a large window simply has more room.
- **Your choice:** Small, Normal, Large or Larger, in **Settings → Look → Size**.

## Lighter while you talk

- **The big scene rests** while you talk into another app. The pill shows your voice, and
  the graphics are left to the speech model and to the app you're using.
- With VoicePrompt in front, the scene draws 30 pictures a second in place of 60, and it no
  longer gets more expensive in a larger window.
- The speech model lets other apps go first while you talk, and works at full speed from
  the moment you stop. The words and the time they take are the same.
- If the graphics driver stops Nemotron, it now carries on with the processor, as the other
  models already did.

## Validation limits

The release checks minimize, close and reopen the real app on a hosted Windows computer,
for a moment and for longer, from normal and maximized, and after its page and graphics
processes were stopped, and look at the picture on the screen each time. That computer has
no graphics card, and **the empty window never appeared there** in 2.0.1 or 2.1.0 by
minimizing alone. The fix covers the ways it can happen, but it is not confirmed on the
computer that reported it. See the [release record](release-acceptance-2.1.1.md).

Windows binaries remain **unsigned by a Windows publisher** and may show a
SmartScreen warning. The app still verifies the update signature, installer size
and SHA-256 before installing.

## Going back

VoicePrompt 2.1 stays available on the releases page and reads the same data.
