# VoicePrompt 2.1.2

Nemotron on your graphics chip gets its accuracy back, cloud voices answer sooner, and every
scene is drawn in full sharpness.

## Update your app

Open **Settings → App → Check for updates**, choose **Update now**, then select
**Restart to update**. New installations use **VoicePrompt-Setup-2.1.2-x64.exe**
from this release. Your settings, chosen model, history, dictionary, tasks,
timers, alarms and downloaded models are kept. Nemotron on the graphics chip fetches a
22 MB speech engine the first time it starts.

## The right words from your graphics chip

- **The speech engine is changed.** Version 2.0.1 brought an engine whose graphics code
  mistakes some older AMD Radeon chips for another kind. On the graphics chip Nemotron now
  uses the release before it, with the graphics code that was accurate in October, and it
  keeps the fixes for the first words and for memory. The processor keeps the newer engine,
  which is faster there.
- **The app checks your chip.** Each time a model loads on the graphics chip, it reads one
  known recording. If the words are wrong, VoicePrompt uses the chip in a more careful way,
  and the processor if that isn't enough. It remembers the answer until your graphics driver
  or the engine changes.
- **Test both on this computer** in **Settings → Models**. The processor and the graphics chip
  read your last recording, and you see both texts, the time each took and the words that
  differ. Nothing leaves your computer.

## Cloud voices answer sooner

- The connection opens when you start talking and stays open, so you no longer wait for it at
  the end.
- **Deepgram, Sarvam and ElevenLabs hear you while you speak.** Your voice leaves the computer
  as you talk and not only when you stop. Cancelling stops the rest from being sent. The
  other providers still get the whole recording at the end.
- If the connection breaks, the whole recording is sent again the old way, so no words are lost.
- Prompt mode and editing by voice keep their connection open too.

## Sharp and smooth

- Scenes are drawn at your screen's real size. Before, they were drawn below 720p and stretched.
- With VoicePrompt in front they move at 60 pictures a second. If your graphics chip can't
  keep up, or you're dictating, the scene gives way first and your words come first.
- **Settings → Look → Picture** has **Sharp and smooth**, and **Light** for a slow laptop.

## Validation limits

The graphics fix rests on the engine's own change history and on measurements on the
maintainer's laptop in October. **It has not been tried on a Radeon chip yet**, which is what
the new test is for. Cloud voices were measured with stand-ins for each provider, not with
real keys. Full sharpness on a real graphics chip is not measured either. See the
[release record](release-acceptance-2.1.2.md).

Windows binaries remain **unsigned by a Windows publisher** and may show a
SmartScreen warning. The app still verifies the update signature, installer size
and SHA-256 before installing.

## Going back

VoicePrompt 2.1.1 stays available on the releases page and reads the same data.
