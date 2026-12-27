# VoicePrompt 2.1 release record (2.1.0)

Prepared on 27 December 2026 following the maintainer's requests for a layout that fits a
normal laptop window, hotkeys that are set by pressing them, a bigger interface update
with more motion, a wave of the year in place of a heat map, cloud speech with every main
provider, Tamil and Tanglish, a usage meter, and a prompt writer that uses Gemini.

## Required publication checks

The matching `v2.1.0` tag must refer to main. The stable workflow rebuilds the app, reruns
the automated release checks, signs metadata with the existing update key and tests
installation, the upgrade from 2.0.1 and rollback.

Track the source, job results and hosted verification in the
[stable workflow](https://github.com/MD-SOHAIL-AI/voiceprompt/actions/workflows/release.yml)
and [release assets](https://github.com/MD-SOHAIL-AI/voiceprompt/releases/tag/v2.1.0).

## What the new checks do

- `scripts/check_keys.py` presses real keys on a hosted Windows computer with Notepad in
  front: a combination starts and finishes dictation without reaching Notepad, choosing a
  key keeps it from every app, Undo takes back a paste and refuses after typing, reading a
  selection puts the clipboard back, and Windows Credential Manager keeps and forgets a key.
- `desktop/scripts/verify-ui.cjs` opens every page at 1101 by 640, 1000 by 524, 800 by 525
  and 640 by 420, and fails when a page is too wide or a button leaves the window.
- `tests/test_cloud.py` and `tests/test_cloud_flow.py` run each provider's documented
  requests and answers against a stand-in, with refusals, rate limits, timeouts and lost
  connections, and check that a recording is never lost and never sent without consent.

## Cloud providers

Deepgram, Sarvam, Groq, Gemini, AssemblyAI, OpenAI, ElevenLabs, Azure, Speechmatics and
Gladia. Google Cloud Speech-to-Text is left out: its documentation signs in with a cloud
project and not with a simple key. Gemini covers Google. Free amounts are the providers'
own published figures, dated in `voiceprompt/cloud.py`.

**No request has been made to a real provider.** There were no keys to test with.

## Memory and processor

2.0.1 and 2.1 installed side by side on the same hosted Windows computer (four cores, no
graphics card, 1366 by 768), run in turn, two rounds each, with every process and WebView2
counted. "Reserved" is committed private memory. The processor is a share of one core over
eight seconds. No speech model was loaded.

| State | 2.0.1 reserved | 2.1 reserved | 2.0.1 processor | 2.1 processor |
| --- | --- | --- | --- | --- |
| Home, left alone | 219 to 223 MB | 221 to 223 MB | 0.2 to 0.4% | 0 to 0.2% |
| In the tray | 221 to 225 MB | 223 to 232 MB | 0.2% | 0.2 to 0.4% |
| Talking, app open | 237 to 240 MB | 240 to 241 MB | 4.5 to 7.2% | 5.1 to 10.4% |
| Talking, only the pill | 230 to 232 MB | 232 to 240 MB | 36 to 41% | 33 to 34% |

The measured 2.1 build drew its scenes one step sharper than the release does without a
graphics card, so its figures while talking are on the high side.

## Outstanding device acceptance

Real provider keys, physical microphones and keyboards, the scenes' speed and the floating
window's transparency on AMD, Intel and NVIDIA graphics, mixed display scales, screen
readers, and the destination-app matrix for Undo and editing by voice. Local Tamil is only
in Whisper Small Multilingual, which is weak at it. Windows publisher signing remains
deferred.

## Model catalog

Do not publish an entry for the `cohere` or `compact` engine to the shared online list
while 0.7.1 apps are in use.
