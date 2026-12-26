# VoicePrompt 0.9.0 release record

Prepared on 26 December 2026 following the maintainer's request to redesign the
whole interface, the logo and the floating window, improve the app and fix its
bugs, and ship it through the in-app update channel.

## Required publication checks

The matching `v0.9.0` tag must refer to main. The stable workflow rebuilds the
app, reruns the automated release checks, signs metadata with the existing update
key and tests installation, upgrade from 0.8.0 and rollback. The browser and
packaged-app checks open every screen and settings tab, measure contrast in all
fourteen theme variants and run accessibility rules on each.

Track the source, job results and hosted verification in the
[stable workflow](https://github.com/MD-SOHAIL-AI/voiceprompt/actions/workflows/release.yml)
and [release assets](https://github.com/MD-SOHAIL-AI/voiceprompt/releases/tag/v0.9.0).

## Outstanding device acceptance

Unverified on real hardware: the pill's transparency and motion on AMD, Intel and
NVIDIA graphics, Esc on a physical keyboard, physical microphones, mixed display
scales, screen readers, and the destination-app matrix. Windows publisher signing
remains deferred.

## Data compatibility

Settings stay at version 8 with two new optional switches, which 0.8.0 ignores.
The pill position keeps its stored meaning. Appearance moves to a new key: the old
default Black becomes Umbra, and every other choice is kept. `usage.json` is new
and optional.

## Model catalog

Unchanged. The rule from 0.8.0 stands: do not publish an entry for the `cohere`
engine to the shared online list while 0.7.1 apps are in use.
