# VoicePrompt 2.1.3 release record

Prepared on 2 January 2027 after the maintainer called the floating window dated, asked for a
complete redesign that takes as little space as possible, and approved a picture of it.

## Required publication checks

The matching `v2.1.3` tag must refer to main. The stable workflow rebuilds the app, reruns
the automated release checks, signs metadata with the existing update key and tests
installation, the upgrade from 2.1.2 and rollback.

Track the source, job results and hosted verification in the
[stable workflow](https://github.com/MD-SOHAIL-AI/voiceprompt/actions/workflows/release.yml)
and [release assets](https://github.com/MD-SOHAIL-AI/voiceprompt/releases/tag/v2.1.3).

## The floating window

| | 2.1.2 | 2.1.3 |
| --- | --- | --- |
| Resting | 156 × 40 | 36 × 36 |
| Listening | 264 × 46 | about 222 × 36 |
| No words heard | 156 × 40, then 360 × 460 | about 260 × 36 |
| Reminder | 344 × 108 | about 280 × 36 |
| Opened | 360 × 460 | 320 × 112 |

- Every state was looked at in five themes, and the listening line in all 36. `themes.test.ts`
  checks the contrast of its colours and that every theme has its pictures.
- `island.rs` tests where the window goes: the fixed bottom edge, corners, a second display,
  one that was unplugged, and positions saved by older versions.
- The native checks open, use and fold the window on Windows, measure the drop at 52 by 52 with
  its shadow, and confirm that it never keeps the keyboard.

MEASURED

## Dependency audit

As in the [2.1.2 record](release-acceptance-2.1.2.md#dependency-audit). No dependency changed.

## Outstanding device acceptance

The new window on the maintainer's own screen and scaling, its smoothness on a real graphics
chip, and everything listed in the [2.1.2 record](release-acceptance-2.1.2.md).
