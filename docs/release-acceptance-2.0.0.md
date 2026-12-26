# VoicePrompt 2.0 release record

Prepared on 26 December 2026 following the maintainer's request to redesign the
whole interface, the logo and the floating window, improve the app and fix its
bugs, and ship it through the in-app update channel.

## Required publication checks

The matching `v2.0.0` tag must refer to main. The stable workflow rebuilds the
app, reruns the automated release checks, signs metadata with the existing update
key and tests installation, upgrade from 0.8.0 and rollback. The browser and
packaged-app checks open every screen and settings tab, draw every theme, measure
its contrast and run accessibility rules on each.

Track the source, job results and hosted verification in the
[stable workflow](https://github.com/MD-SOHAIL-AI/voiceprompt/actions/workflows/release.yml)
and [release assets](https://github.com/MD-SOHAIL-AI/voiceprompt/releases/tag/v2.0.0).

## Measured on a hosted Windows computer without a graphics card

- The installer from this source updated 0.7.1 and 0.8.0 in place, kept saved data
  and went back to each.
- Memory with the window open: about 330 MB, against 289 MB for 0.8.0. While
  talking with only the floating window: about 345 MB, against 330 to 340 MB.
- Processor use after half a minute without input: under 2% of one core.
- The window fits the work area of a 1024 by 768 screen.

These numbers include every WebView2 process and the resting speech engine, and
not a loaded speech model.

## Outstanding device acceptance

Unverified on real hardware: the scenes' speed and the floating window's transparency on AMD, Intel and
NVIDIA graphics, Esc on a physical keyboard, physical microphones, mixed display
scales, screen readers, and the destination-app matrix. Windows publisher signing
remains deferred.

## Data compatibility

Settings stay at version 8 with two new optional switches, voice shortcuts and
writing styles, which 0.8.0 ignores. History items may name an app.
The pill position keeps its stored meaning. Appearance moves to a new key. Each old
palette becomes the closest new theme: Black opens as Rift. `usage.json` is new
and optional.

## Model catalog

Unchanged. The rule from 0.8.0 stands: do not publish an entry for the `cohere`
engine to the shared online list while 0.7.1 apps are in use.
