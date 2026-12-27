# VoicePrompt

<img src="docs/images/logo.png" alt="The VoicePrompt logo: five rays of light through two open doors" width="96">

Local voice typing and daily focus tools for Windows 10/11 x64.

Hold **Right Ctrl**, speak, then release. VoicePrompt finishes the complete recording and pastes the text once. Speech recognition and transcript processing run locally. No AI API keys are needed.

## Download and install

Get the Windows Setup executable from [GitHub Releases](https://github.com/MD-SOHAIL-AI/voiceprompt/releases). Install it for your Windows account, open VoicePrompt, and follow the microphone setup steps. Python and terminal commands are not required for the packaged app.

[VoicePrompt 2.0](https://github.com/MD-SOHAIL-AI/voiceprompt/releases/tag/v2.0.1)
is a complete redesign with 32 living themes, a new logo and floating window, voice
shortcuts, writing styles, spoken tasks and timers, and many fixes. It also needs less
memory, for laptops with 8 GB or less, and adds a very small speech model. It arrives
through the signed in-app update channel once the release workflow publishes it.
On installed versions 0.6.1 or later, open **Settings → App → Check for updates**, choose
**Update now**, then **Restart to update**. Older versions need one manual
installation. Saved data and model caches are preserved. Update signatures are
verified by the app; Windows publisher signing remains separate. See the
[release notes](docs/release-notes-2.0.1.md) for installation and validation limits.

The stable release version is **2.0.1**, shown as VoicePrompt 2.0 and newer than 0.8.0. See the
[release record](docs/release-acceptance-2.0.1.md) for automated
gates and outstanding device acceptance. Candidates remain excluded from the
stable update feed. Ordinary main pushes do not publish releases.

Windows can show **Windows protected your PC** for these unsigned installers.
Publisher signing is not configured yet. See [Windows signing and SmartScreen](docs/windows-signing.md)
for the verified cause, signing setup, and guidance for existing preview downloads.

Uninstall from **Windows Settings → Apps → Installed apps → VoicePrompt**. The uninstaller closes the installed app and speech workers, removes installed files, shortcuts, and VoicePrompt startup entries, and keeps your settings, history, tasks, and shared model cache. A downloaded installer or a developer's source/build folders remain until you remove them yourself. The `Uninstall VoicePrompt Startup.bat` file only disables automatic startup; it does not uninstall the app.

If you used the 0.4.0 uninstaller while VoicePrompt was running and files remain, install 0.4.1 into the same folder, then uninstall again. This repairs the installation record so the fixed uninstaller can remove those files.

## App updates

Version 0.6.1 adds **Check for updates** in Settings and an **Update now** action
when a stable release is available. Downloads are verified before installation;
choose **Restart to update** when ready. Existing users install the first
updater-enabled version manually once. Saved data and cached models are preserved.
Automatic checks can be disabled. Update signatures and GitHub release hosting
require no paid service; Windows publisher signing remains separate.

Maintainers publish updates by pushing a matching version tag after merging to
main. See [update setup and release instructions](docs/app-updates.md).

## Voice typing

Version 0.7.1 adds a downloadable model library and persistent insertion
recovery. See [model library and recovery](docs/model-library.md) for operation,
catalog publication, and verification limits.

In **Settings → Look**, choose one of 32 themes for the app and for the floating
window, or a pair that follows light and dark in Windows. Changes save
automatically. **Moving scenes and transitions** keeps the app still when it is
off, and so does the reduced motion setting in Windows. **Show the floating
window** hides or reveals it; **Keep it visible when idle** keeps it on screen, as does the
pin in its panel. Recordings, timers, alarms and reminders show it either way.
Drag it anywhere, on any display.

In **Settings → Text**, your dictionary fixes names and terms, **Leave out "um"**
drops hesitations in English, and **Say "new line"** turns those words into line
breaks. Both are off until you choose them. **Settings → Shortcuts** holds phrases
that type saved text, and a writing style for code tools, chats, email and
everything else. With VoicePrompt itself in front, you can say "add a task", "start
a 25 minute timer", "set an alarm for 7 30 am" or "open history"; dictation into
any other app is never read as a command. The home screen counts today's
words. That is three numbers in `usage.json` on this computer, and never text.

1. Open **Settings → Models**, download a model, then choose **Use model**. Choose a microphone and use **Check microphone**.
2. Wait for **Ready**.
3. Put the cursor in the destination application.
4. Hold Right Ctrl, speak, and release. Press Esc to cancel. Settings also offers press-to-start/stop mode and alternative keys.
5. The final text appears at the cursor and in VoicePrompt. The floating pill says **Pasted** after insertion. If insertion needs attention, the pill offers **Paste** and **Copy**, with the transcript kept available.

Recordings support five minutes, with an elapsed timer and a warning during the last ten seconds. A 180 ms release tail preserves final syllables. When recognition falls behind, capture continues and the indicator says it is catching up. Microphone failures, recognition timeouts, and duration limits have explicit messages.

Failed recognition can be retried from memory. This audio is cleared when recovered, discarded, replaced by another recording, or on exit; it is never automatically written to disk. Audio with microphone frame drops is never pasted as a complete recording. Cancel ends the session without inserting text.

After 15 minutes without dictation, VoicePrompt ends the speech model and returns
its memory to Windows. The next recording starts at once and keeps your words while
the model reloads. Change this in **Settings → Models → Free the model's memory when idle**.

If recognition returns no text, the recording is also kept for **Retry recording**.
If recording keys or modifiers remain held for two seconds after recognition, the
text becomes available to copy and the app can accept another recording.

## What is included

- Dictation, local transcript history, custom dictionary, voice shortcuts, writing styles, microphone setup, tray, and a floating status indicator.
- Whisper, Moonshine, Parakeet, Nemotron, and Cohere recognition options. New profiles use Whisper base.en on CPU; existing choices are preserved.
- Tasks with notes and reminders; activity timers of any duration; configurable Pomodoro cycles.
- One-time and repeating alarms, dismiss/snooze reminders, and a pending-reminders inbox.
- Codeforces, LeetCode, CodeChef, and AtCoder contest schedules. Codeforces needs no key; other platforms use your CLIST credentials through **Contests → Connect CLIST**.
- Soft recording clicks with preview controls, startup preferences, clipboard restoration, and history limits.

Timers and planner data work offline. Alarm delivery requires VoicePrompt to be running and Windows awake. Closing the main window keeps the tray running. Choose **Quit** from the tray or app menu to exit.

## Data and privacy

Settings, history, planner data, runtime caches, and bounded diagnostics live under `%LOCALAPPDATA%\VoicePrompt`. Existing data stays in place; configuration migration and the first desktop planner upgrade create backups. Uninstall preserves user data and cached models.

Audio and transcript processing remain local. Gemini and OpenRouter integrations and key-entry controls have been removed. Upgrading retires VoicePrompt's old provider credentials from Windows Credential Manager; a failed removal can be retried in Settings. Version 0.7.1 downloads models only on request and can refresh signed model metadata from GitHub. Contest schedules use their existing online services. CLIST credentials remain in Windows Credential Manager, separate from settings and SQLite.

History contains transcript text and the name of the app it went to, on this device. Window titles are only read to tell, for example, Gmail from another site in a browser, and are never stored. Set its limit to zero to disable future persistence, or use **Clear history**. Diagnostic metrics contain timestamps, duration, backlog, stop reason, engine, and outcome, without transcript text or audio. No telemetry is uploaded automatically.

Automatic app update checks contact GitHub for release metadata and can be disabled
in Settings. Installers download only when you choose Update now. Audio,
transcripts, and diagnostic logs are not included in update requests.

## Run from source

Use 64-bit Python 3.11 on Windows for the build environment:

```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements-lock.txt
cd desktop
npm ci
npm run tauri -- dev
```

Native development also requires Node 24, Rust stable, Microsoft C++ Build Tools with a Windows SDK, and the Microsoft WebView2 Runtime. `Start VoicePrompt.bat` opens a staged or installed native build. The previous Qt source interface is available with `python VoicePrompt.pyw --legacy-qt` for recovery. See [desktop development](desktop/README.md).

The normal runtime dependencies are in `requirements.txt`. `python scripts/fetch_rnnoise.py` adds the optional RNNoise library to a source checkout; keep it disabled unless it improves your recognition results. The lock file records the tested Windows build environment.

## Structure

- **Presentation:** `desktop/src` contains React/TypeScript, shared state, forms and the floating island. `desktop/src-tauri` owns native windows, the tray, process containment and restricted external links. Qt/Tk presentation is excluded from the new package.
- **Controller:** `main.py` owns session lifecycle, settings, insertion, and recovery. Shared states and stop reasons live in `state.py`.
- **Audio and recognition:** `recorder.py`, `session.py`, and `backend_process.py` separate capture from potentially slow recognition. One persistent, isolated process owns the selected model.
- **Services:** `desktop_sidecar.py` adapts the existing controller, planner, contest, history, credentials and storage services through bounded JSON lines. Both native windows use one engine.
- **Release:** `packaging/` defines the engine and per-user installer. Routine CI tests without publishing; stable version tags use `scripts/build_update_release.py` to build and verify update-signed releases.

## Test and build

```powershell
.\.venv\Scripts\python -m unittest discover -s tests -v
.\.venv\Scripts\python scripts/check_engine_bridge.py
cd desktop
npm ci
npm run test
npm run build
cd ..
.\scripts\build_desktop.ps1 -AllowUnsignedPreview
```

The build script needs Inno Setup 6, either under `.tools\inno` or supplied with `-InnoCompiler`. Public release builds require `-SignThumbprint` with a trusted certificate identity; they sign and verify the desktop, speech engine, installer and uninstaller. `-AllowUnsignedPreview` explicitly builds a test installer with an `unsigned-preview` filename. Outputs include SHA-256 checksums and a signing report. See [signing setup](docs/windows-signing.md) and [release instructions](docs/releasing.md).

The build self-check launches the Tauri executable and all four frozen speech workers without personal settings, microphone, hooks or model downloads. Separate WebView2 integration checks exercise the actual packaged engine using a disposable profile. These checks verify packaging and workflows; speech accuracy and physical microphone/global-key behavior require manual acceptance.

For a five-minute offline endurance replay of bundled licensed public speech:

```powershell
.\.venv\Scripts\python scripts/verify_endurance.py --seconds 300 --backend nemotron
```

This requires the selected model/runtime to be cached. It measures replay performance, not physical-key handling, microphone capture, clipboard delivery, or recognition accuracy.

## Earlier measurements and licensing

The [performance review](docs/performance-review.md), [Nemotron implementation](docs/nemotron-upgrade.md), [Parakeet implementation](docs/parakeet-upgrade.md), and [model comparison](docs/model-comparison-2026-10.md) document the earlier pipeline and laptop measurements. Their two-second-queue and Tk descriptions are historical; this README describes the current app.

Application code is [MIT licensed](LICENSE). Dependencies and model weights retain their own terms; see [third-party notices](THIRD_PARTY_NOTICES.md) and the licenses directory in packaged builds.
