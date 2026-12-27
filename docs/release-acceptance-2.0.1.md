# VoicePrompt 2.0 release record (2.0.1)

Prepared on 27 December 2026 following the maintainer's request to cut the memory the
app and its speech models use "without dropping any accuracy as well as the latency",
add more models, and ship that together with the 2.0 redesign as one update. People see
**VoicePrompt 2.0**. The full number is 2.0.1, because the `v2.0.0` tag was built but
never published. The redesign's own record is
[release-acceptance-2.0.0.md](release-acceptance-2.0.0.md).

## Required publication checks

The matching `v2.0.1` tag must refer to main. The stable workflow rebuilds the
app, reruns the automated release checks, signs metadata with the existing update
key and tests installation, upgrade from 0.8.0 and rollback.

Track the source, job results and hosted verification in the
[stable workflow](https://github.com/MD-SOHAIL-AI/voiceprompt/actions/workflows/release.yml)
and [release assets](https://github.com/MD-SOHAIL-AI/voiceprompt/releases/tag/v2.0.1).

## Speech models, before and after

Both versions of the app's own code on the same hosted Windows computer, on the CPU with
four threads, over 200 clips of 4 to 20 seconds of Indian English lectures from the NPTEL
set, fed like a microphone. "In use" is the working set once ready. "Its own" is the
private part, which no other app can reuse without the page file.

| Model | In use | Its own | Peak | Word errors | Time after release |
| --- | --- | --- | --- | --- | --- |
| Nemotron, 0.8.0 | 975 MB | 954 MB | 979 MB | 12.6% / 13.5% | 0.20 s |
| Nemotron, now | 663 MB | 134 MB | 944 MB | 11.7% / 12.2% | 0.16 s |
| Nano, 0.8.0 | 328 MB | 46 MB | 466 MB | 10.0% / 10.7% | 0.40 s |
| Nano, now | 294 MB | 24 MB | 441 MB | 10.0% / 10.7% | 0.40 s |
| Parakeet 110M, new | 194 MB | 92 MB | 267 MB | 14.7% / 16.0% | 0.20 s |

The two error rates are the first and second hundred clips. On 40 joined clips of about a
minute, Nemotron went from 12.3% to 11.8%, and Nano stayed at 12.8%, so Nemotron
is ahead of Nano in long dictation.

Nemotron still reserves about 3.2 GB of address space on the CPU (3.8 GB before), which its
runtime sets up and mostly never touches. That limit is compiled into NVIDIA's library.

Tried and left out: a 4-bit Nemotron and Nemotron on transcribe.cpp (more word errors),
WebView2 switches (no gain), and trimming the resting engine (a slower first key press).
Not added to the picker: Granite 470M Turbo (no capitals or punctuation), Parakeet Ultra,
Unified and Nemotron Labs (over 930 MB), Moonshine Medium (slower and less accurate), and
Canary 180M (drops words).

## The app without a speech model

Every process, WebView2 included, by `scripts/measure_memory.ps1` on a computer without a graphics
card. "Reserved" is committed private memory.

| State | 0.8.0 | 2.0.0 | Now |
| --- | --- | --- | --- |
| Window open, in use | 136 MB | 152 MB | 146 MB |
| Window open, reserved | 284 MB | 299 MB | 196 MB |
| In the tray, in use | 86 MB | 94 MB | 68 MB |
| In the tray, reserved | 288 MB | 295 MB | 156 MB |

## Updating

The installer from this source updated 0.8.0 and the unpublished 2.0.0 in place, went back
to each and forward again. The chosen model, hotkey, recording mode, dictionary and
history were kept each time. Going back with Parakeet 110M selected starts the older app
and asks for another model.

## Outstanding device acceptance

Nemotron's new runtime is unverified on real graphics hardware, where the app runs it by
default. On Mesa's software Vulkan, both runtimes loaded, wrote the same words as on the CPU
in six clips, and took the same total time within 2%. With graphics processing the model
sits in graphics memory, so the savings in the table apply to the processor. Also unverified: the scenes' speed and the floating window's transparency on
AMD, Intel and NVIDIA graphics, Esc on a physical keyboard, physical microphones, mixed
display scales, screen readers, and the destination-app matrix. Windows publisher signing
remains deferred.

## Model catalog

The bundled list is version 3. Do not publish an entry for the `cohere` or `compact` engine
to the shared online list while 0.7.1 apps are in use.
