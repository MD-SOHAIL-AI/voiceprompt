# VoicePrompt 2.1.4 release record

Prepared on 2 January 2027 after the maintainer saw a rough drop, flicker and lag in the floating
window of 2.1.3 on a laptop with Radeon graphics, in every theme.

## Required publication checks

The matching `v2.1.4` tag must refer to main. The stable workflow rebuilds the app, reruns
the automated release checks, signs metadata with the existing update key and tests
installation, the upgrade from 2.1.3 and rollback.

Track the source, job results and hosted verification in the
[stable workflow](https://github.com/MD-SOHAIL-AI/voiceprompt/actions/workflows/release.yml)
and [release assets](https://github.com/MD-SOHAIL-AI/voiceprompt/releases/tag/v2.1.4).

## Why 2.1.3 passed its checks

- Its drop was looked at, not measured. The rough ring is in the pictures of its own test.
- Its test voice sent thirty readings a second on time. The engine sent at most one for every block
  of sound, and the microphone's driver chooses how long that is, from a few milliseconds to more
  than sixty. The loop that passes them on wakes up late.

## What checks it now

- `verify-drop.cjs` compares the window's drop with a smooth drawing of the same theme, in 35
  themes at 125% and in three themes at 100, 125, 150, 175 and 200%. It fails on a drop with
  one sample for each pixel. It also fails when a strand or an edge lies between two pixels, or
  when the window uses the graphics card to draw.
- `test_desktop_bridge.py` checks that the engine now takes thirty readings a second with every length
  of block. `wave.test.ts` plays them the way they arrive and checks that the line moves evenly, and that a quiet microphone fills it while a silent room leaves it flat. `drop.test.ts` checks that a thin ring stays whole.

## Measured

Both versions on GitHub Windows runners without a graphics card, 1920 × 1080 at 125%, in the
Singularity theme. The voice is a recorded one at the level of a quiet laptop microphone, sent at
the irregular times of an engine with blocks of 64 milliseconds. A speech model was recognising on the processor next to it.

| While you speak | 2.1.3 | 2.1.4 |
| --- | --- | --- |
| New pictures of the line, each second | 12 | 64 |
| Longest pause between two of them | 188 ms | 19 ms |
| Processor, of one core, without the speech model | 14% (12% to 17%) | 14% (13% to 15%) |
| Memory | 180 to 186 MB | 176 to 182 MB |

2.1.3 drew its scene with the processor here, because there is no graphics card. On a computer
with one it was faster than this, by how much is not known.

At rest the drop was photographed on Windows at 100, 125, 150 and 175%, and it is the smooth
drawing, pixel by pixel.

## Dependency audit

As in the [2.1.3 record](release-acceptance-2.1.3.md#dependency-audit). No dependency changed.

## Outstanding device acceptance

The hosted computers have no graphics card, so flicker and lag on the maintainer's Radeon were not
reproduced there. What caused extra graphics work in this window is gone. Everything listed in
the [2.1.3 record](release-acceptance-2.1.3.md) is still open.
