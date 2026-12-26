# VoicePrompt 0.8.0 release record

Prepared on 26 December 2026 following the maintainer's request to add the new
model, fix the bugs found in review and ship through the in-app update channel.

## Required publication checks

The matching `v0.8.0` tag must refer to main. The stable workflow rebuilds the
app, reruns the automated release checks, signs metadata with the existing update
key and tests installation, upgrade from 0.7.1 and rollback. Main additionally
requires `scripts/check_models.py`: the packaged engine downloads the pinned Nano
weights through the model library, verifies their hash, recognizes public speech,
releases its worker, reloads it and must return the same transcript.

Track the source, job results and hosted verification in the
[stable workflow](https://github.com/MD-SOHAIL-AI/voiceprompt/actions/workflows/release.yml)
and [release assets](https://github.com/MD-SOHAIL-AI/voiceprompt/releases/tag/v0.8.0).

## Outstanding device acceptance

Nano on Vulkan with real graphics hardware is unverified; hosted test computers
have none, so only its CPU path and the fallback are exercised. Physical
microphone and hotkey trials, the destination-app matrix, clean normal-user
Windows 10/11 lifecycle, screen readers and complete DPI trials remain unverified.
Windows publisher signing remains deferred.

## Model catalog

The bundled list is version 2 and adds the `cohere` engine. Do not publish an entry
for that engine to the shared online list yet: apps up to 0.7.1 reject a list that
contains an engine they do not know. Versions from 0.8.0 skip such entries. The next
published list needs version 3 or later.
