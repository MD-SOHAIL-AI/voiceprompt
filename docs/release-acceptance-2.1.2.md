# VoicePrompt 2.1.2 release record

Prepared on 27 December 2026 after the maintainer reported that Nemotron was fast but much
less accurate on the graphics chip than on the processor, that cloud voices were slow, and
that the moving scenes looked blurry.

## Required publication checks

The matching `v2.1.2` tag must refer to main. The stable workflow rebuilds the app, reruns
the automated release checks, signs metadata with the existing update key and tests
installation, the upgrade from 2.1.1 and rollback.

Track the source, job results and hosted verification in the
[stable workflow](https://github.com/MD-SOHAIL-AI/voiceprompt/actions/workflows/release.yml)
and [release assets](https://github.com/MD-SOHAIL-AI/voiceprompt/releases/tag/v2.1.2).

## Accuracy on the graphics chip

- On the maintainer's own laptop in October, NeMo-Speech.cpp 0.2.0 made 14 errors in 183
  words on Vulkan and 15 on the processor ([comparison](model-comparison-2026-10.md)).
- VoicePrompt 2.0.1 moved to 0.4.0, which brought about two months of changes to the Vulkan
  code of ggml. Its snapshot was taken hours before a fix for
  [older AMD chips being taken for an unknown kind](https://github.com/ggml-org/llama.cpp/issues/33118),
  whose symptom is wrong text.
- Version 0.3.1 has the graphics code of 0.2.0 with the later fixes for the first words and
  for memory. On hosted computers it wrote the same words as 0.4.0 on the processor and on a
  software Vulkan device in 12 clips.
- On a hosted Windows processor, 530 clips came out the same with 0.3.1 and 0.4.0 but for 11,
  and 0.4.0 needed about a fifth less time. So the processor keeps 0.4.0, and only the
  graphics chip uses 0.3.1.

This is strong evidence and not proof: no hosted computer has a Radeon chip, so the wrong
words themselves were never reproduced. The check at every load and the test in Settings
exist for that reason.

## Cloud voices

The wait from letting go of the key to the text was measured with a stand-in server that
answers after 0.2 seconds, over a 10 Mbit/s line. Deepgram, Sarvam and ElevenLabs hear the
voice while it is spoken.

| Round trip | Spoken | 2.1.1 | Deepgram, Sarvam, ElevenLabs | The others |
| --- | --- | --- | --- | --- |
| 40 ms | 3 s | 0.49 s | 0.29 s | 0.43 s |
| 40 ms | 20 s | 1.08 s | 0.28 s | 1.00 s |
| 230 ms | 3 s | 1.47 s | 0.66 s | 1.17 s |
| 230 ms | 20 s | 2.32 s | 0.66 s | 2.06 s |

A provider's own thinking time comes on top and is outside VoicePrompt's control.

## Drawing while you talk

On a hosted Windows computer without a graphics card, 2.1.2 was not heavier than 2.1.1 while
talking, neither in front nor into another app, and used the same memory. Such a computer always
gets the light picture. What full sharpness costs on a real graphics chip is not measured. There
the scene times itself, and lowers its pace and then its sharpness when it takes too long.

## Dependency audit

[RUSTSEC-2026-0724](https://rustsec.org/advisories/RUSTSEC-2026-0724), published on
27 December 2026, is a denial of service in `zbus`, a D-Bus library for Linux. Two Tauri plugins
list it for Linux only and accept no fixed version yet. `scripts/audit_rust.ps1` leaves out this
one notice, and only while `cargo tree` shows that the Windows app is built without `zbus`.

## Outstanding device acceptance

Nemotron, Cohere and Parakeet 110M on a real AMD graphics chip, the cost and smoothness of
full sharpness there, cloud voices with real keys, and everything listed in the
[2.1.1 record](release-acceptance-2.1.1.md).
