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

The window was filmed on Windows at 175% with animations on: unfolding, folding, opening, every
tab, Escape, a drag to the right edge and one to the top left corner. The native window keeps one
size, so no picture flashes in the wrong place, and a click beside or above the drop reaches the
window underneath.

Measured on four GitHub Windows runners without a graphics chip, 1920 × 1080 at 125%, in the
Singularity theme, with the main window closed:

| | 2.1.2 | 2.1.3 |
| --- | --- | --- |
| Processor at rest, of one core | 0% to 0.4% | 0% to 0.6% |
| Processor while talking, of one core | 17% (9% to 23%) | 18% (10% to 30%) |
| Memory at rest | 207 to 211 MB | 208 to 216 MB |
| Memory while talking | 217 to 231 MB | 220 to 234 MB |

The runners differ more from each other than the two versions do. The dictation was a recorded
pattern of sound levels, so no speech model is part of these figures.

## Dependency audit

`zbus` 5.19.3 and `zvariant` 5.15.3 fix RUSTSEC-2026-0724, 0740, 0741 and 0752, so the exception
in the [2.1.2 record](release-acceptance-2.1.2.md#dependency-audit) is gone. Both are D-Bus
libraries that two Tauri plugins use on Linux; the Windows app is built without them. No other
dependency changed.

## Outstanding device acceptance

The new window on the maintainer's own screen and scaling, its smoothness on a real graphics
chip, and everything listed in the [2.1.2 record](release-acceptance-2.1.2.md).
