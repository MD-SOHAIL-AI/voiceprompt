# VoicePrompt 0.8.0

A lighter and more accurate speech model joins the model picker, and VoicePrompt
now gives a model's memory back to Windows when you are not dictating.

## Update your app

Open **Settings → Check for updates**, choose **Update now**, then select
**Restart to update**. New installations use **VoicePrompt-Setup-0.8.0-x64.exe**
from this release. Your settings, chosen model, history, dictionary, tasks,
timers, alarms and downloaded models are kept. Your model does not change until
you choose another one.

## What is new

- **Cohere Transcribe 2 Nano** is in **Settings → Models**. It is an Apache-2.0
  model with a 319 MB download, against 667 MB for Nemotron. Download it, then
  choose **Use model**. It runs on graphics through Vulkan and changes to the CPU
  by itself when graphics are missing, give wrong results or stop working.
- **Free model memory when idle** in Settings ends the speech model after
  15 minutes without dictation, for every model. The next recording still starts
  at once: your words are kept while the model reloads, so only that first
  transcript takes longer. Choose another time, or Never to keep the model loaded.
- Parakeet, Moonshine, Nemotron and Cohere no longer load Whisper's software
  into memory.

## What is fixed

- Cancelling a recording no longer makes the app miss the words of the next one.
  The model reloads by itself, and cancelling is no longer shown as an error.
- A speech worker that stops while the app is idle is replaced when you next
  record, instead of failing that recording.
- The Models page says when a RAM figure leaves out graphics memory.
- Building the app no longer needs 16 audio and plotting packages, and the
  filelock, Vite, serde_json, url, cookie and rustix versions with published
  security problems are updated.
- An online model list that is older than the one in the app no longer reads as
  unavailable, and one unsupported entry no longer hides the whole list.

## How the models compared

One hundred Indian English lecture clips (13 minutes, 1,754 words) on a 4-core
Linux server CPU, with 4 threads. Nano and Nemotron ran as ONNX builds in that
test, so expect the app's own engines to differ in speed and memory.

| Model | Word errors | Processing time for each second of audio | Memory |
| --- | --- | --- | --- |
| Cohere Transcribe 2 Nano, 4-bit | 10.2% | 0.08 s | 667 MB (806 MB peak) |
| Parakeet v2, 8-bit | 11.9% | 0.08 s | 977 MB |
| Nemotron, 8-bit | 14.4% | 0.31 s | 962 MB |

In this app's own engines on a hosted Windows computer without graphics, the speech
worker peaked at 444 MB for Nano, 926 MB for Parakeet and 993 MB for Nemotron.

Nano recognizes finished stretches of speech, cut at your pauses. Nemotron works
while you speak, so it can still finish sooner after you release the key: 0.3 s
against 0.9 s for a 14-second clip on that computer's processor. All of them
recognize English; choose Whisper Small for other languages.

## Validation limits

The release checks include an upgrade from 0.7.1 and recognition of public speech
with the packaged Nano engine on Windows. The test computers have no graphics
processor, so Nano on real AMD, Intel or NVIDIA graphics is unverified, as are
physical microphone and hotkey trials. See the
[release record](release-acceptance-0.8.0.md).

Windows binaries remain **unsigned by a Windows publisher** and may show a
SmartScreen warning. The app still verifies the update signature, installer size
and SHA-256 before installing.

## Going back

Version 0.7.1 stays available on the releases page. Before returning to it, choose
a model other than Cohere, because older versions do not know it and will ask you
to pick another.
