# VoicePrompt 2.1.1 release record

Prepared on 27 December 2026 after the maintainer reported that the window came back empty
after minimizing it, that 2.1 looked zoomed in, and that
the app felt heavy while transcribing.

## Required publication checks

The matching `v2.1.1` tag must refer to main. The stable workflow rebuilds the app, reruns
the automated release checks, signs metadata with the existing update key and tests
installation, the upgrade from 2.1.0 and rollback.

Track the source, job results and hosted verification in the
[stable workflow](https://github.com/MD-SOHAIL-AI/voiceprompt/actions/workflows/release.yml)
and [release assets](https://github.com/MD-SOHAIL-AI/voiceprompt/releases/tag/v2.1.1).

## The empty window

The report is a picture of a 1920 by 1080 screen filled with `#0a1f2c`, the page colour of
the Aurora theme, without the title bar buttons.

- The released 2.0.1 and 2.1.0 were put away and opened again in more than 20 ways on hosted Windows
  computers without a graphics card. Minimizing alone never gave an empty window.
- The same picture did appear when an error was caused inside the page: React removes
  everything it drew, and only the page colour is left. Nothing in 2.1.0 recovered from it.
- Neither the app nor the web view library told WebView2 that a minimized window can't be
  seen, or that it can be seen again. Another WebView2 app traced the same report to its
  page being put to rest while minimized.

The release therefore covers each of these: the web view follows the taskbar and draws
again on return, a failed page starts again or says so, and a lost page process is
reloaded. Faults are noted in `windows.log` in the app's log folder, with the place in the
program and never with any dictated text.

## What the new check does

`scripts/check_restore.ps1` minimizes, closes and reopens the packaged app, for a moment
and for 75 seconds, from normal and maximized, and after stopping its graphics and page
processes. Each time it looks at the picture on the screen and asks the page whether it is
drawing. It then causes an error inside the page and expects the message with a way back.

## While you talk

The same talk was drawn by the released 2.1.0 and this version on one hosted Windows
computer without a graphics card, in front, behind another app and with only the pill.
Nemotron and Nano were fed the same speech in real time by both versions, alone and with
four other busy programs. The figures are in the
[pull request](https://github.com/MD-SOHAIL-AI/voiceprompt/pulls?q=is%3Apr+lighter). The
speech model's own work, text and finishing time did not change.

## Outstanding device acceptance

The empty window and the load while talking on the reporting computer and its AMD graphics, and everything listed in
the [2.1.0 record](release-acceptance-2.1.0.md).
