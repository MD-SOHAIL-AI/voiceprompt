from __future__ import annotations

import argparse
import copy
import threading
import time
import traceback
import os
import logging
from concurrent.futures import ThreadPoolExecutor, CancelledError
from dataclasses import replace

from voiceprompt.audio import RNNoise
from voiceprompt.config import ENGLISH_BACKENDS, Settings, config_dir, history_path, load_settings, save_settings, validate_settings, legacy_model_id
from voiceprompt.diagnostics import Diagnostics
from voiceprompt.history import TranscriptionHistory
from voiceprompt.hotkeys import KeyCapture, PushToTalkHotkey
from voiceprompt.instance import ShutdownRequest, SingleInstance
from voiceprompt.injector import TextInjector
from voiceprompt.keys import ROLES, objection
from voiceprompt import meter, prompts, vault
from voiceprompt.cloud import PROVIDERS, CloudError, CloudTranscriber, check as check_key
from voiceprompt.wire import Line, direct
from voiceprompt.last_paste import LastPaste
from voiceprompt.recorder import PushToTalkRecorder, RecorderConfig
from voiceprompt.cleanup import clean_transcript
from voiceprompt.commands import Outcome, run_command
from voiceprompt.session import DictationSession, IncompleteRecording
from voiceprompt.stats import Stats
from voiceprompt.startup import set_startup, startup_enabled
from voiceprompt import compare, graphics
from voiceprompt.backend_process import ON_GRAPHICS, create_managed_transcriber as create_transcriber
from voiceprompt.ui import FloatingPill, TrayApp
from voiceprompt.worker import AudioWorkerContext
from voiceprompt.planner import PlannerService
from voiceprompt.state import WAKE_TIMEOUT_SECONDS, SessionState, StopReason
from voiceprompt.windows import clicked, foreground_window, is_terminal, modifiers_down, is_voiceprompt_window, restore_destination, undo_shortcut, window_application
from voiceprompt.sounds import SoundFeedback
from voiceprompt.writing import Shaped, shape


class VoicePromptApp:
    """One worker owns model/capture operations; hotkey callbacks only signal work."""

    def __init__(self, preload_model: bool | None = None, *, presentation=None) -> None:
        self.settings = load_settings()
        self.settings.startup_on_boot = startup_enabled() if not os.environ.get("VOICEPROMPT_ACCEPTANCE_DIR") else False
        if self.settings.startup_on_boot:
            set_startup(True)  # Refresh an existing startup entry to use the local environment.
        initial_storage_warning = ""
        try:
            save_settings(self.settings)
        except OSError:
            initial_storage_warning = "Settings are readable but could not be saved. Check available disk space and folder permissions."
        from voiceprompt.credentials import retire_cloud_credentials
        self.credential_warning = retire_cloud_credentials()
        self.status = "idle"
        self.last_error = ""
        self.detail = "Prepare your microphone and model to begin."
        self.latest_text = ""
        self.insertion_status = "none"
        self.insertion_reason = ""
        self.delivery_pending = False
        self._delivery_target = 0
        self._delivery_session_id = 0
        self._delivery_text = ""
        self._history_id = ""
        self._repeat_text = ""  # The last dictation, whatever happened to it.
        self._last_paste: LastPaste | None = None
        self.spoken_text = self.changed_by = ""
        self.command = None
        self._recent_audio = None
        self.elapsed_seconds = 0.0
        self.backlog_seconds = 0.0
        self.download_progress = {}
        self.storage_warning = initial_storage_warning
        self._failed_audio = None
        self._preparation_cancelled = False
        self._control = threading.RLock()
        self._audio_worker = AudioWorkerContext()
        self._executor = ThreadPoolExecutor(
            max_workers=1, thread_name_prefix="dictation", initializer=self._audio_worker.initialize,
        )
        self._working = False
        self._idle_since = time.perf_counter()
        self._work_cancel = threading.Event()
        self._ready = False
        self._quitting = False
        self._updating = False
        self.shutdown_requested = lambda: False
        self._current_id = 0
        self._work_started_at = 0.0
        self._session: DictationSession | None = None
        self._pending_settings: Settings | None = None
        self._desired_settings = copy.deepcopy(self.settings)
        self._settings_revision = self._applied_settings_revision = 0
        self.sounds = SoundFeedback()
        self._heard = ""  # The last celebration that was played.
        self._planner_error = ""
        try:
            self.planner = PlannerService(config_dir() / "planner.sqlite3", network_enabled=not bool(os.environ.get("VOICEPROMPT_ACCEPTANCE_DIR")))
        except Exception as exc:
            # A corrupt or unavailable optional Planner must not prevent voice typing.
            self.planner = None
            self._planner_error = f"Planner storage could not open ({type(exc).__name__}). Your existing data has been kept."
        self._planner_ui = None
        self.recorder = self._new_recorder(self.settings)
        from voiceprompt.model_library import ModelLibrary
        self.models = ModelLibrary(config_dir() / 'models/library', busy=lambda: self._working or self._quitting)
        self.transcriber = self._new_transcriber(self.settings)
        self._asset_identity = None
        self._selecting = False
        self.written_by = ""  # Set when a local model stepped in for the cloud.
        self.key_check: dict | None = None  # The last answer about a cloud key.
        self._gemini: Line | None = None  # Prompt mode's connection.
        self.comparison: compare.Comparison | None = None
        self.injector = self._new_injector(self.settings)
        self.history = TranscriptionHistory(history_path(), limit=self.settings.max_history)
        try:
            self.latest_text = self._repeat_text = self.history.last()
        except (OSError, ValueError):
            self.storage_warning = "History could not be read. Its original file has been kept; voice typing is still available."
        self.stats = Stats(config_dir() / "days.json")
        try:
            self.stats.load(self.history.load())
        except (OSError, ValueError):
            self.stats.load()
        self.diagnostics = Diagnostics(config_dir())
        self.hotkey = self._new_hotkey(self.settings)
        self.capture = KeyCapture(in_front=lambda: is_voiceprompt_window(foreground_window()),
                                  accept_injected=bool(os.environ.get("VOICEPROMPT_ACCEPTANCE_DIR")))
        pill_factory, tray_factory = presentation or (FloatingPill, TrayApp)
        self.pill = pill_factory(
            get_settings=lambda: self.settings, on_open_settings=self.open_settings,
            on_retry=self.retry_last, on_quit=self.quit, on_moved=self.update_pill_position,
            on_planner=self.open_planner, on_root_ready=self._planner_root_ready,
            controller=self,
        )
        self.tray = tray_factory(
            get_status=self.get_status, get_last_error=lambda: self.last_error,
            get_settings=lambda: self.settings, on_settings_saved=self.update_settings,
            on_retry=self.retry_last,
            on_toggle_startup=self.toggle_startup, on_preload_model=self.preload_model,
            on_quit=self.quit, get_runtime_info=self.runtime_info,
            on_planner=self.open_planner,
            controller=self,
        )
        should_preload = (self.settings.preload_model and self.settings.onboarding_completed) if preload_model is None else preload_model
        if should_preload and self._has_voice(self.settings):
            self.preload_model()

    def run(self) -> None:
        self.hotkey.start()
        self.tray.run_detached()
        self.pill.run()

    def _planner_root_ready(self, root) -> None:
        if self.planner is not None:
            self.planner.start()

    def open_planner(self) -> None:
        self.pill.show_page("Tasks")

    def _reminder_audio_busy(self) -> bool:
        # Keep alert sounds away from microphone capture and the stop cue/paste.
        return self._quitting or self._session is not None or self.recorder.is_recording

    def _play_reminder_sound(self) -> bool:
        with self._control:
            if self._reminder_audio_busy():
                return False
            self.sounds.play("reminder")
            return True

    def quit(self) -> None:
        with self._control:
            if self._quitting:
                return
            self._quitting = True
            self._current_id += 1
            if self._session is not None:
                self._session.cancel.set()
                self._session.request_release(StopReason.CANCELLED)
        self.transcriber.interrupt()
        self._failed_audio = None
        self._recent_audio = None
        self.models.close()
        self.capture.stop()
        self.hotkey.stop()
        self.tray.stop()
        if self.planner is not None:
            self.planner.request_stop()
        self.pill.call(lambda: self._planner_ui.close() if self._planner_ui else None)
        self.sounds.close()
        self.pill.stop()
        try:
            self._executor.submit(self._close_resources)
        except RuntimeError:
            self._close_resources()
        self._executor.shutdown(wait=False)

    def prepare_update(self) -> None:
        """Quiesce under the hotkey lock without discarding retained audio."""
        with self._control:
            if self._quitting or self._working or self._session is not None or self.recorder.is_recording:
                raise ValueError("Finish recording, recognition and model preparation before restarting to update.")
            if self._failed_audio is not None:
                raise ValueError("Recover or discard your retained recording before restarting to update.")
            models = getattr(self, 'models', None)
            if models and models.thread and models.thread.is_alive():
                raise ValueError('Finish or cancel the model download before restarting to update.')
            if self.insertion_status == "pending" or self._pending_settings is not None:
                raise ValueError("Wait for your text and saved settings before restarting to update.")
            self._updating = True

    def cancel_update(self) -> None:
        with self._control:
            self._updating = False

    def _close_resources(self) -> None:
        try:
            callbacks = [self.recorder.close, self.transcriber.close, self.injector.cancel_restore, self.diagnostics.close]
            if self.planner is not None: callbacks.insert(0, self.planner.close)
            for callback in callbacks:
                try: callback()
                except Exception: logging.getLogger(__name__).warning("A resource could not close normally")
        finally:
            self._audio_worker.close()

    def get_status(self) -> str:
        with self._control:
            return self.status

    def set_status(self, status: str, session_id: int | None = None) -> None:
        with self._control:
            if self._quitting or (session_id is not None and session_id != self._current_id):
                return
            self.status = status
            self.pill.set_status(status)
            self.tray.refresh()

    def runtime_info(self) -> str:
        model = self.transcriber.loaded_model or ("resting to free memory" if self._asleep() else "not loaded")
        info = f"{self.transcriber.backend_name}: {model}"
        if self.transcriber.fallback_reason:
            info += f" | Fallback: {self.transcriber.fallback_reason}"
        if self.recorder.host_api:
            info += f" | {self.recorder.host_api}, {self.recorder.sample_rate} Hz"
        if self.recorder.fallback_reason:
            info += f" | Capture fallback: {self.recorder.fallback_reason}"
        if self._pending_settings is not None:
            info += " | Settings waiting for this session to finish"
        return info

    def _asleep(self) -> bool:
        return getattr(self.transcriber, "asleep", False) is True

    def release_idle_model(self, now: float | None = None) -> bool:
        """Give the model's memory back to Windows after a quiet spell.

        The app stays ready: the next recording starts at once and its audio is
        kept while the model reloads.
        """
        with self._control:
            minutes = self.settings.idle_unload_minutes
            if (not minutes or self._working or self._quitting or self._updating or not self._ready
                    or self._asleep() or (time.perf_counter() if now is None else now) - self._idle_since < minutes * 60):
                return False
            finish = self.transcriber.sleep()
            if finish is None:
                return False
            self.detail = "Ready. The model is resting to free memory and reloads when you record."
        finish()
        return True

    def open_settings(self) -> None:
        self.pill.show_page("Settings")

    @staticmethod
    def _has_voice(settings: Settings) -> bool:
        return settings.speech_source == "cloud" or settings.selected_model_id != "none"

    def _new_transcriber(self, settings: Settings):
        if settings.speech_source != "cloud":
            return create_transcriber(settings)
        name = settings.cloud_provider
        return CloudTranscriber(
            name, model=settings.cloud_models.get(name) or PROVIDERS[name].models[0], language=settings.cloud_language, style=settings.tanglish_style,
            resource=settings.azure_resource, key=lambda: vault.read(name), used=self._cloud_used, local=self._local_backup,
            room=lambda seconds: meter.room(self.stats, self.settings, name, requests=1, seconds=seconds))

    def _cloud_used(self, provider: str, amounts: dict) -> None:
        self.stats.used(provider, **amounts)

    def _local_backup(self):
        """A local model that can take over when the cloud doesn't answer. Never the other way round."""
        settings = replace(self.settings, speech_source="local")
        if settings.selected_model_id in {"none", "legacy"}:
            return None
        if settings.cloud_language != "en":
            if settings.selected_model_id != "whisper-small":
                return None  # The other local models only know English.
            settings.language = "ta"
        try:
            runtime = self.models.runtime_settings(settings)
        except ValueError:
            return None
        return create_transcriber(runtime) if getattr(runtime, "model_directory", "") else None

    def save_key(self, provider: str, key: str) -> None:
        if provider not in PROVIDERS:
            raise ValueError("Choose a supported cloud provider.")
        vault.save(provider, key)
        self.key_check = {"provider": provider, "state": "checking", "message": "Checking the key…"}
        threading.Thread(target=self._check_key, args=(provider, vault.read(provider)), name="check-key", daemon=True).start()
        if self.settings.speech_source == "cloud" and self.settings.cloud_provider == provider and not self._ready:
            self.preload_model()

    def _check_key(self, provider: str, key: str) -> None:
        name = PROVIDERS[provider].name
        try:
            answer = ("good", f"{name} accepted your key.") if check_key(provider, key) else ("saved", f"Saved. {name} checks it with your first dictation.")
        except CloudError as exc:
            answer = ("bad", f"{name} did not accept this key. Copy it again from its page.") if exc.reason == "key" else ("saved", f"Saved, but it couldn't be checked. {exc}")
        except Exception:
            answer = ("saved", "Saved, but it couldn't be checked now.")
        self.key_check = {"provider": provider, "state": answer[0], "message": answer[1]}

    def remove_key(self, provider: str) -> None:
        if provider not in PROVIDERS:
            raise ValueError("Choose a supported cloud provider.")
        vault.remove(provider)
        self.key_check = None

    def _begin_work(self) -> int:
        self._working = True
        self._work_cancel.clear()
        self._work_started_at = time.perf_counter()
        self._current_id += 1
        return self._current_id

    def _submit_work(self, sid, worker, *args):
        def failed(future):
            try:
                error = future.exception()
            except CancelledError as exc:
                error = exc
            if error is not None:
                with self._control:
                    if self._quitting or sid != self._current_id: return
                    self._ready = False
                    self._record_error(RuntimeError("The audio worker could not finish. Restart the engine to recover."))
                    self._complete_work(sid)
        try:
            future = self._executor.submit(worker, *args)
        except RuntimeError:
            self._ready = False
            self._record_error(RuntimeError("The audio worker is unavailable. Restart the engine to recover."))
            self._complete_work(sid)
            return
        future.add_done_callback(failed)

    def preload_model(self) -> None:
        with self._control:
            if self._working or self._quitting or self._updating:
                return
            sid = self._begin_work()
            self.last_error = ""
            self._preparation_cancelled = False
            self.detail = "Preparing model and microphone. Speak after Ready appears."
            self.set_status("loading model", sid)
            self._submit_work(sid, self._preload_worker, sid)

    def select_model(self, model_id):
        with self._control:
            if self._working or self._updating or self._quitting:
                raise ValueError('Finish the current operation before changing models.')
            self.models.model(model_id)
            sid = self._begin_work()
            self.last_error = ''
            self.set_status('loading model', sid)
            self.detail = 'Verifying and preparing the selected model…'
            self._preparation_cancelled = False
            self._submit_work(sid, self._select_model_worker, model_id, sid)

    def _select_model_worker(self, model_id, sid):
        old = copy.deepcopy(self.settings)
        try:
            model = self.models.model(model_id)
            selected = replace(old, selected_model_id=model_id, backend=model['engine'], speech_source="local")
            if model['engine'] == 'whisper': selected.model = model['variant']
            if model['engine'] == 'moonshine': selected.streaming_model = model['variant']
            self.models.runtime_settings(selected, verify=True)
            self._ready = False
            self.settings = selected
            self._asset_identity = None
            self._prepare()
            save_settings(selected)
            self._desired_settings = copy.deepcopy(selected)
            self.last_error = ''
            self.detail = 'Model ready. Hold your recording key to dictate.'
        except Exception as exc:
            self.transcriber.close()
            self.settings = old
            self._desired_settings = copy.deepcopy(old)
            self.transcriber = self._new_transcriber(old)
            self._asset_identity = None
            self._ready = False
            self._record_error(exc)
        finally:
            self._complete_work(sid)

    def delete_model(self, model_id, *, allow_shared=False):
        with self._control:
            if self._working or self._updating or self._quitting:
                raise ValueError('Finish recording and preparation before deleting a model.')
            self.models.model(model_id)
            selected = self.settings.selected_model_id == model_id
            if selected:
                self.transcriber.close()
                self._ready = False
                self._asset_identity = None
            try:
                freed = self.models.delete(model_id, allow_shared=allow_shared)
            except Exception:
                if selected:
                    self.detail = 'Deletion did not finish. Prepare the current model to use it again.'
                    self.set_status('idle')
                raise
            if selected:
                settings = replace(self.settings, selected_model_id='none')
                save_settings(settings)
                self.settings = settings
                self._desired_settings = copy.deepcopy(settings)
                self.last_error = ''
                self.detail = 'Model deleted. Download and select a model in Settings → Models to dictate.'
                self.set_status('idle')
            return freed

    def _prepare(self) -> None:
        if self._preparation_cancelled or self._quitting:
            raise RuntimeError("Preparation cancelled. Select Prepare to try again.")
        cloud = self.settings.speech_source == "cloud"
        runtime = self.settings if cloud else self.models.runtime_settings(self.settings, verify=True)
        identity = self._model_identity(runtime)
        if identity != self._asset_identity:
            self.transcriber.close()
            self.transcriber = self._new_transcriber(runtime)
            self._asset_identity = identity
        self.transcriber.progress = self._download_progress
        self.transcriber.preload()
        if self._preparation_cancelled or self._quitting:
            raise RuntimeError("Preparation cancelled. Select Prepare to try again.")
        self.recorder.prepare()
        if self.settings.noise_suppression:
            RNNoise().close()
        self._ready = True

    @staticmethod
    def _model_identity(runtime):
        if runtime.speech_source == "cloud":
            name = runtime.cloud_provider
            return ("cloud", name, runtime.cloud_models.get(name), runtime.cloud_language, runtime.tanglish_style, runtime.azure_resource)
        return (runtime.selected_model_id, getattr(runtime, 'model_directory', ''), runtime.nemotron_device,
                runtime.device, runtime.compute_type, runtime.cpu_threads, runtime.whisper_phrase_decoding)

    def _preload_worker(self, sid: int) -> None:
        started = time.perf_counter()
        try:
            self._prepare()
            self.last_error = ""
            self.download_progress = {}
            self.detail = "Hold your recording key, speak, then release to paste."
            self._record_metrics(
                "ready", backend=self.transcriber.backend_name, model=self.transcriber.loaded_model,
                warmup_seconds=time.perf_counter() - started,
                capture_open_seconds=self.recorder.capture_open_seconds,
                input_latency_seconds=self.recorder.input_latency_seconds,
                capture_host_api=self.recorder.host_api,
                model_fallback=bool(self.transcriber.fallback_reason),
                capture_fallback=bool(self.recorder.fallback_reason),
            )
        except Exception as exc:
            self._ready = False
            self._record_error(exc)
        finally:
            self._complete_work(sid)

    def _prompt_pressed(self) -> None:
        self._start_or_finish("prompt")

    def _edit_pressed(self) -> None:
        self._start_or_finish("edit")

    def _start_or_finish(self, purpose: str) -> None:
        """These keys begin with one press and finish with the next."""
        with self._control:
            if self._recording_active():
                self.stop_recording()
                return
            if self._working or self._quitting or self._updating or self._selecting:
                return
            target = foreground_window()
            if not vault.read("gemini"):
                self._tell("Add your Gemini key in Settings → Prompt mode first.")
            elif purpose == "edit" and (not target or is_voiceprompt_window(target)):
                self._tell("Select text in another app, then press the key again.")
            elif purpose == "edit" and is_terminal(target):
                self._tell("Text in a terminal can't be edited by voice.")
            elif purpose == "edit":
                self._selecting = True
                threading.Thread(target=self._edit_selection, args=(target,), name="read-selection", daemon=True).start()
            else:
                self.start_recording(purpose=purpose)

    def _edit_selection(self, target: int) -> None:
        """Copy what is selected, then listen for what to do with it."""
        try:
            self._wait_for_modifiers()
            text = self.injector.copy_selection(target, lambda: self._quitting or self._working)
            if window_application(target)["kind"] == "code" and text.endswith("\n") and text.count("\n") == 1:
                text = ""  # Code editors copy the whole line when nothing is selected.
            problem = "" if text.strip() else "Select some text first, then press the key again."
        except Exception as exc:
            text, problem = "", str(exc) if getattr(exc, "reason", None) else "The selected text could not be read here."
        with self._control:
            if self._quitting or self._working:
                pass
            elif problem:
                self._tell(problem)
            elif foreground_window() == target:
                self.start_recording(purpose="edit", selection=text)
            self._selecting = False

    def _reach_gemini(self) -> None:
        """Connect while the person speaks. It sends nothing yet."""
        host = PROVIDERS["gemini"].host
        if self._gemini is None and direct(host):
            self._gemini = Line(host)
        if self._gemini is not None:
            self._gemini.warm()

    def _with_gemini(self, session: DictationSession, text: str, settings: Settings) -> Shaped | None:
        """What Prompt mode or an edit made of the words. None leaves the page as it is."""
        edit = session.purpose == "edit"
        self.detail = "Gemini is changing your text." if edit else "Gemini is shaping your prompt."
        options = dict(key=vault.read("gemini"), model=settings.cloud_models.get("prompts") or prompts.MODELS[0],
                       used=lambda provider, amounts: self._cloud_used(provider, amounts), cancelled=lambda: session.cancel.is_set() or self._quitting, send=self._gemini)
        try:
            meter.room(self.stats, settings, "gemini", requests=1)
            return (Shaped(prompts.edit(session.selection, text, **options), text, "Edit by voice") if edit
                    else Shaped(prompts.improve(text, **options), text, "Prompt mode"))
        except CloudError as exc:
            if exc.reason != "cancelled":
                self._tell(f"{exc} " + ("Your text was not changed." if edit else "Your own words were used."))
            return None if edit else Shaped(text)

    def start_recording(self, *, purpose: str = "text", selection: str = "") -> None:
        with self._control:
            if self._working or self._quitting or self._updating:
                return
            if not self._ready:
                # A cold model must become ready before accepting speech.
                self.preload_model()
                return
            sid = self._begin_work()
            self.last_error = ""
            self._failed_audio = None
            self._recent_audio = None
            self.insertion_status = "pending"
            self.insertion_reason = ""
            self.delivery_pending = False
            self.elapsed_seconds = self.backlog_seconds = 0.0
            self.command = None
            self.written_by = ""
            session = DictationSession(sid, purpose=purpose, selection=selection)
            if purpose != "text":
                self._reach_gemini()
            if self.settings.speech_source == "cloud":
                session.finalization_timeout = WAKE_TIMEOUT_SECONDS  # Time for a local model to take over.
            if self._asleep():
                session.waking = True
                session.finalization_timeout = WAKE_TIMEOUT_SECONDS
            session.target_window = foreground_window()
            if is_voiceprompt_window(session.target_window):
                # Spoken commands count only in VoicePrompt's own window.
                session.commands = bool(session.target_window) and purpose == "text"
                session.target_window = 0
            else:
                session.target = window_application(session.target_window)
            self._session = session
            self._recovery_target = session.target_window
            self._recovery_application = session.target
            self.sounds.stop()  # Do not capture a reminder that was already playing.
            settings = copy.deepcopy(self.settings)
            self.detail = "Starting microphone…"
            self.set_status(SessionState.STARTING.value, sid)
            self._submit_work(sid, self._dictation_worker, session, settings)

    def stop_recording(self) -> None:
        with self._control:
            if self._session is None or self._session.release.is_set():
                return
            self._session.request_release()
            self.set_status("transcribing", self._session.session_id)

    def _hotkey_pressed(self) -> None:
        session = self._session
        if session is not None and not session.release.is_set() and (self.settings.recording_mode == "toggle" or session.purpose != "text"):
            self.stop_recording()
        else:
            self.start_recording()

    def _hotkey_released(self) -> None:
        if self.settings.recording_mode == "ptt":
            self.stop_recording()

    def _recording_active(self) -> bool:
        """Asked inside the keyboard hook, so it must not wait for a lock."""
        session = self._session
        return session is not None and not session.release.is_set()

    def _hotkey_cancelled(self) -> None:
        with self._control:
            if self._recording_active():
                self.cancel_current()

    def _dictation_worker(self, session: DictationSession, settings: Settings) -> None:
        sid = session.session_id
        outcome, failed = "error", False
        try:
            text, duration = session.run(
                self.recorder, self.transcriber, hotwords=self._hotwords(settings),
                noise_suppression=settings.noise_suppression,
                on_recording_started=lambda: self._recording_cue("start", session, settings),
                on_recording_stopped=lambda: self._recording_cue("stop", session, settings),
                on_progress=lambda elapsed, backlog, failed: self._recording_progress(session, elapsed, backlog, failed),
            )
            if session.cancel.is_set():
                return
            self.set_status("transcribing", sid)
            source = self.transcriber.backend_name
            # Said on screen, because the person chose who may hear them.
            self.written_by = self.transcriber.fallback_reason if source.startswith("cloud:") else ""
            text = clean_transcript(text, settings)
            self._validate_transcript(session, text)
            if session.commands and self._run_command(session, text, duration):
                outcome = "command"
                return
            if session.purpose != "text" and text.strip():
                shaped = self._with_gemini(session, text, settings)
                if shaped is None:
                    outcome = "command"
                    self.insertion_status, self.insertion_reason, self.delivery_pending = "none", "", False
                    self._repeat_text = self.latest_text = text
                    return
            else:
                shaped = shape(text, settings, kind=session.target["kind"], app=session.target["name"])
            text = shaped.text
            # Guard final insertion against quit/stale workers. Never paste partials.
            with self._control:
                if self._quitting or sid != self._current_id or session.cancel.is_set():
                    return
                if text.strip():
                    self.latest_text = self._repeat_text = text
                    self._last_paste = None
                    self._delivery_text = text
                    self._delivery_target = session.target_window
                    self._delivery_session_id = sid
                    self.spoken_text, self.changed_by = shaped.spoken, shaped.changed_by
                    self._recent_audio = session.audio_queue.retained() or None
                    if session.purpose == "prompt" and shaped.spoken:
                        self._save_history(shaped.spoken, duration, source, session.target["name"])  # What was really said.
                    self._save_history(text, duration, source, session.target["name"])
                    self.stats.add(shaped.spoken if session.purpose != "text" and shaped.spoken else text, duration, session.target["name"])
            if text.strip() and settings.paste_injection:
                self.detail = "Release the recording key and any modifiers to finish pasting."
                paste_deadline = time.monotonic() + 2.0
                modifiers_released = True
                wait_started = time.perf_counter()
                while getattr(self.hotkey, "pressed", False) is True or modifiers_down():
                    if self._quitting or session.cancel.wait(0.02):
                        return
                    if time.monotonic() >= paste_deadline:
                        modifiers_released = False
                        break
                session.metrics["paste_wait_seconds"] = time.perf_counter() - wait_started
                with self._control:
                    if self._quitting or session.cancel.is_set() or sid != self._current_id:
                        return
                    paste_allowed = modifiers_released and session.target_window and foreground_window() == session.target_window
                if paste_allowed:
                    try:
                        note = self._note_paste(session.target_window)
                        pasted_at = self.injector.inject(text, target_window=session.target_window,
                            cancelled=lambda: self._quitting or session.cancel.is_set() or sid != self._current_id)
                    except Exception as exc:
                        outcome = "text"
                        self.insertion_status = "copy"
                        self.insertion_reason = getattr(exc, "reason", "paste_failed")
                        self.delivery_pending = True
                        self.detail = str(exc) if getattr(exc, "reason", None) else "Automatic paste could not finish. Try Paste to previous app, or Copy."
                    else:
                        session.metrics["release_to_paste_seconds"] = pasted_at - session.released_at
                        outcome = "paste_sent"
                        self._remember_paste(note)
                        self.insertion_status = "sent"
                        self._landed(settings)
                        self.detail = "Paste sent. If text is missing, use Paste to previous app or Copy."
                else:
                    outcome = "text"
                    self.insertion_status = "copy"
                    self.insertion_reason = "modifier_held" if not modifiers_released else "no_destination" if not session.target_window else "focus_changed"
                    self.delivery_pending = True
                    self.detail = ("Text ready. Release your modifiers and use Paste to previous app or Copy." if not modifiers_released else
                                   "Text ready. Start dictation with the cursor in another application to paste automatically; use Copy for this transcript." if not session.target_window else
                                   "Text ready. The active window changed; use Paste to previous app or Copy.")
            else:
                outcome = "text" if text.strip() else "empty"
                self.insertion_status = "copy" if text.strip() else "none"
                self.insertion_reason = "manual_mode" if text.strip() else "no_speech"
                self.delivery_pending = bool(text.strip())
                if text.strip():
                    self._landed(settings)
                self.detail = "Text ready to copy." if text.strip() else "No speech detected. Check your microphone and try again."
            self.last_error = ""
            if session.stop_reason == StopReason.DURATION_LIMIT:
                self.detail = "Five-minute recording limit reached. " + self.detail
            if not text.strip() and duration > 0:
                self._failed_audio = session.audio_queue.retained() or None
                if self._failed_audio:
                    self.detail = "No speech recognized. Retry the recording, or check your microphone and noise suppression."
            session.audio_queue.clear()
        except Exception as exc:
            # A failed session also sets its own cancel flag, so go by the reason.
            failed = session.stop_reason != StopReason.CANCELLED or not isinstance(exc, IncompleteRecording)
            self._ready = False
            if not self._quitting and failed:
                self._record_error(exc)
            outcome = "incomplete" if isinstance(exc, IncompleteRecording) else "error"
            if session.stop_reason not in {StopReason.CANCELLED, StopReason.CAPTURE_FAILED}:
                self._failed_audio = session.audio_queue.retained() or None
            if session.stop_reason == StopReason.CAPTURE_FAILED:
                self.recorder.close()
        finally:
            if session.cancel.is_set() and not failed:
                self._resume_after_cancel()
            session.metrics['insertion_reason'] = self.insertion_reason
            session.metrics['target_known'] = bool(session.target_window)
            self._record_metrics(
                "dictation", session_id=sid, backend=self.transcriber.backend_name,
                model=self.transcriber.loaded_model, noise_suppression=settings.noise_suppression,
                outcome=outcome, **session.metrics,
            )
            self._complete_work(sid)

    def _resume_after_cancel(self) -> None:
        """Cancelling ends the speech worker. Reload it behind the scenes so the
        next recording works without preparing the model by hand."""
        with self._control:
            transcriber = self.transcriber
            self.last_error = ""
            if not self.delivery_pending and self.insertion_status != "sent":
                self.detail = "Recording cancelled."
            if self._quitting or getattr(transcriber, "prepared", False) is not True:
                return
            self._ready = True

        def reload():
            try:
                transcriber.wake()
            except Exception:
                pass  # The next recording tries again and reports any failure.
        threading.Thread(target=reload, name="reload-model", daemon=True).start()

    def _recording_cue(self, cue: str, session: DictationSession, settings: Settings) -> None:
        with self._control:
            if self._quitting or session.cancel.is_set() or session.session_id != self._current_id:
                return
            if settings.sound_feedback:
                self.sounds.play(cue, settings.sound_pack)
            if cue == "start":
                self.detail = "Listening. Release your recording key to finish."
                self.set_status(SessionState.LISTENING.value, session.session_id)
            else:
                self.detail = "Finishing the complete recording…"
                self.set_status(SessionState.FINISHING.value, session.session_id)

    def _landed(self, settings: Settings) -> None:
        """A small sound for words that arrived, and a bigger one for a record."""
        moment = self.stats.moment
        with self._control:
            if settings.sound_feedback and settings.win_sounds and not self._quitting:
                self.sounds.play("big" if moment and moment["id"] != self._heard else "win", settings.sound_pack)
            self._heard = moment["id"] if moment else ""

    def _recording_progress(self, session, elapsed, backlog, failed):
        with self._control:
            if session.session_id != self._current_id or self._quitting:
                return
            self.elapsed_seconds, self.backlog_seconds = elapsed, backlog
            if session.waking and "session_setup_seconds" not in session.metrics and not failed:
                self.detail = ("Listening while the model reloads. Your words are being kept." if not session.release.is_set()
                               else "Reloading the model, then finishing your recording…")
                return
            if session.release.is_set():
                self.detail = (f"Finishing your recording. {backlog:.1f} s of audio left." if backlog >= .1 else "Finalizing the complete transcript…")
                return
            state = SessionState.CATCHING_UP if backlog >= 2 or failed else SessionState.LISTENING
            if failed:
                self.detail = "Listening. Recognition stopped; release the key, then retry your recording."
            elif elapsed >= session.max_seconds - 10:
                self.detail = f"Recording ends in {max(0, int(session.max_seconds - elapsed))} seconds at the five-minute limit."
            elif backlog >= 2:
                self.detail = f"Listening. {backlog:.1f} s behind, and your audio is being kept."
            else:
                self.detail = "Listening. Release your recording key to finish."
            if self.status != state.value:
                self.set_status(state.value, session.session_id)

    def _download_progress(self, value):
        self.download_progress = value
        self.detail = value.get("phase", "Preparing model")

    def _complete_work(self, sid: int) -> None:
        with self._control:
            if self._quitting or sid != self._current_id:
                return
            self._working = False
            self._idle_since = time.perf_counter()
            if self.insertion_status == "pending":
                self.insertion_status = "failed" if self.last_error else "cancelled"
                self.insertion_reason = "recognition_failed" if self.last_error else "cancelled"
            self._session = None
            pending, self._pending_settings = self._pending_settings, None
            if pending is not None:
                self.update_settings(pending)
            else:
                self.set_status("error" if self.last_error else "ready" if self._ready else "idle", sid)

    def cancel_current(self):
        with self._control:
            self._work_cancel.set()
            self._ready = False  # Interrupt destroys the loaded speech worker.
            if self._session is not None:
                self._session.cancel.set()
                self._session.request_release(StopReason.CANCELLED)
            elif self._working:
                self._preparation_cancelled = True
            self.detail = "Cancelling…"
        cancellation = getattr(self.transcriber, "cancellation", None)
        target = cancellation() if callable(cancellation) else self.transcriber.interrupt
        threading.Thread(target=target, name="cancel-recognition", daemon=True).start()

    def discard_failed(self):
        with self._control:
            if self._working:
                raise ValueError("Cancel the current operation before discarding a recording.")
            self._failed_audio = None
            self._recent_audio = None
            if self.insertion_status == "pending":
                self.insertion_status = "none"
            self.last_error = ""
            self.detail = "Recording discarded. Prepare the model or start a new recording."
            self.set_status("ready" if self._ready else "idle")

    def retry_failed(self, *, recent=False):
        with self._control:
            audio = self._recent_audio if recent else self._failed_audio
            if self._working or self._quitting or self._updating or not audio:
                return
            sid = self._begin_work()
            chunks = audio
            session = DictationSession(sid)
            session.target_window = getattr(self, '_recovery_target', 0)
            session.target = getattr(self, "_recovery_application", session.target)
            self.command = None
            # Publish the session before submitting work so an immediate Cancel
            # cannot miss the replay and accidentally accept its transcript.
            self._session = session
            self.last_error = ""
            self.set_status("transcribing", sid)
            self.detail = "Retrying the saved recording. The microphone is off."
            self._submit_work(sid, self._retry_audio_worker, session, chunks)

    def _retry_audio_worker(self, session, chunks):
        from voiceprompt.session import ReplayRecorder
        sid = session.session_id
        try:
            if session.cancel.is_set() or self._quitting:
                return
            self._prepare()
            text, duration = session.run(ReplayRecorder(chunks, session), self.transcriber,
                                         hotwords=self._hotwords(self.settings), noise_suppression=self.settings.noise_suppression)
            text = clean_transcript(text, self.settings)
            self._validate_transcript(session, text)
            shaped = shape(text, self.settings, kind=session.target["kind"], app=session.target["name"])
            text = shaped.text
            with self._control:
                if not self._quitting and sid == self._current_id and not session.cancel.is_set():
                    self.insertion_status = "copy" if text.strip() else "none"
                    if text.strip():
                        self.latest_text = self._repeat_text = text
                        self._last_paste = None
                        self._delivery_text = text
                        self._delivery_target = session.target_window
                        self._delivery_session_id = sid
                        self.spoken_text, self.changed_by = shaped.spoken, shaped.changed_by
                        self.delivery_pending = True
                        self.insertion_reason = "recovered"
                        self._save_history(text, duration, self.transcriber.backend_name, session.target["name"])
                        if chunks is not self._recent_audio:
                            # Recognizing the same words again is not more dictation.
                            self.stats.add(text, duration, session.target["name"])
                        self._failed_audio = None
                        self._recent_audio = chunks
                    self.detail = "Recording recovered. Use Copy to insert the text." if text.strip() else "No speech recognized. Your recording is still available to retry or discard."
            if not session.cancel.is_set() and not self._quitting:
                # Replay loads the model; capture must also be valid before Ready.
                self.recorder.prepare()
                self._ready = True
        except Exception as exc:
            self._ready = False
            if not self._quitting:
                self._record_error(exc)
        finally:
            self._record_metrics("retry", session_id=sid, **session.metrics)
            self._complete_work(sid)

    def compare_devices(self) -> None:
        """Read one recording on the processor and on the graphics chip."""
        with self._control:
            if self._working or self._quitting or self._updating:
                raise ValueError("Finish the current operation first.")
            if self.settings.speech_source == "cloud" or self.settings.backend not in ON_GRAPHICS or self.settings.selected_model_id == "none":
                raise ValueError("Choose Nemotron, Cohere or Parakeet 110M first. The others don't use your graphics chip.")
            sid = self._begin_work()
            self.last_error = ""
            self._preparation_cancelled = False
            self.comparison = compare.Comparison("recording" if self._recent_audio else "sample")
            self.detail = "Comparing the processor with the graphics chip. The microphone is off."
            self.set_status("loading model", sid)
            self._submit_work(sid, self._compare_worker, sid, self._recent_audio)

    def dismiss_comparison(self) -> None:
        with self._control:
            if self.comparison is not None and self.comparison.state != "running":
                self.comparison = None

    def _compare_worker(self, sid: int, chunks) -> None:
        comparison = self.comparison
        def cancelled():
            return self._preparation_cancelled or self._quitting
        def using(transcriber):
            self.transcriber = transcriber  # So that Cancel reaches it.
        try:
            runtime = self.models.runtime_settings(self.settings, verify=True)
            self._ready = False
            self.transcriber.close()  # Two models at once would not fit.
            self._asset_identity = None
            audio = compare.sound(chunks) if chunks else compare.sample()
            level = compare.run(comparison, runtime, audio, create=create_transcriber, cancelled=cancelled, using=using)
            graphics.trust().remember(graphics.engine(runtime.backend), level)
            compare.verdict(comparison, level)
        except InterruptedError:
            self.comparison = None
            self._preparation_cancelled = False  # The test was stopped, not dictation: make ready again.
        except Exception as exc:
            comparison.state, comparison.step = "failed", ""
            comparison.message = "The comparison did not finish. " + str(exc)
        try:
            self._prepare()
            self.detail = "Hold your recording key, speak, then release to paste."
        except Exception as exc:
            self._ready = False
            self._record_error(exc)
        finally:
            self._complete_work(sid)

    def paste_result(self, session_id, *, replace_clipboard=False):
        with self._control:
            if self._working or self._quitting or self._updating:
                raise ValueError("Finish the current operation before pasting.")
            if session_id != self._delivery_session_id or not self._delivery_text:
                raise ValueError("This transcript was replaced. Use the current transcript instead.")
            target, text = self._delivery_target, self._delivery_text
            if not target or not restore_destination(target):
                raise ValueError("The previous destination is unavailable. Use Copy and choose a text field.")
            sid = self._begin_work()
            self.insertion_status = "pending"
            self._submit_work(sid, self._paste_result_worker, sid, target, text, replace_clipboard)

    def _paste_result_worker(self, sid, target, text, replace_clipboard):
        try:
            deadline = time.monotonic() + 2
            while modifiers_down() and time.monotonic() < deadline:
                if self._work_cancel.wait(.02):
                    raise RuntimeError('Paste cancelled.')
            note = self._note_paste(target)
            self.injector.inject(text, target_window=target,
                cancelled=lambda: self._quitting or self._work_cancel.is_set() or sid != self._current_id,
                replace_clipboard=replace_clipboard)
            self._remember_paste(note)
            self.insertion_status = "sent"
            self.insertion_reason = ""
            self.delivery_pending = False
            self.detail = "Paste sent. Check the destination before sending it again."
        except Exception as exc:
            self.insertion_status = "copy"
            self.insertion_reason = getattr(exc, "reason", "paste_failed")
            self.delivery_pending = True
            self.detail = str(exc)
        finally:
            self._complete_work(sid)

    def _note_paste(self, window) -> LastPaste:
        """Taken just before a paste, so that nothing after it goes unseen."""
        clicked()  # Forget earlier clicks.
        hook = self.hotkey
        return LastPaste(window, is_terminal(window), hook, hook.touched, None, time.monotonic())

    def _remember_paste(self, note: LastPaste) -> None:
        note.receipt, note.at = self.injector.receipt, time.monotonic()
        self._last_paste = note
        self.hotkey.watch_clicks = bool(self.settings.undo_hotkey)

    def paste_again(self) -> None:
        """The last dictation once more, where the cursor is now."""
        with self._control:
            if self._working or self._quitting or self._updating:
                return
            text, target = self._repeat_text, foreground_window()
            if not text:
                self._tell("There is no text to paste yet.")
            elif not target or is_voiceprompt_window(target):
                self._tell("Click where the text should go, then press the key again.")
            else:
                sid = self._begin_work()
                self._submit_work(sid, self._paste_again_worker, sid, target, text)

    def _paste_again_worker(self, sid, target, text):
        try:
            self._wait_for_modifiers()
            note = self._note_paste(target)
            self.injector.inject(text, target_window=target,
                                 cancelled=lambda: self._quitting or self._work_cancel.is_set() or sid != self._current_id)
            self._remember_paste(note)
            self.delivery_pending = False
            if text == self.latest_text:
                self.insertion_status, self.insertion_reason = "sent", ""
            self._tell("Pasted your last text again.")
        except Exception as exc:
            self._tell(str(exc) if getattr(exc, "reason", None) else "Your last text could not be pasted here.")
        finally:
            self._complete_work(sid)

    def undo_dictation(self) -> None:
        """Take back the last thing a dictation did, or change nothing at all."""
        with self._control:
            if self._working or self._quitting or self._updating:
                return
            done = self.command
            if done is not None and done.undo is not None:
                try:
                    done.undo()
                except ValueError as exc:
                    self._tell(str(exc))
                else:
                    self._tell("Undone.")
                return
            paste = self._last_paste
            if paste is None:
                self._tell("There is no dictation to undo.")
                return
            sid = self._begin_work()
            self._submit_work(sid, self._undo_dictation_worker, sid, paste)

    def _undo_dictation_worker(self, sid, paste: LastPaste):
        try:
            self._wait_for_modifiers()
            if clicked():
                paste.hook.touched += 1
            problem = paste.objection(foreground_window(), self.hotkey)
            if not problem and modifiers_down():
                problem = "Let go of the keys, then try again. Nothing was removed."
            if problem:
                self._tell(problem)
                return
            undo_shortcut()
            self._last_paste = None  # Once only. Another Undo could reach older text.
            self.hotkey.watch_clicks = False
            if self.insertion_status == "sent":
                self.insertion_status = "removed"
            self._tell("Took back your last dictation.")
        except Exception as exc:
            self._tell(str(exc))
        finally:
            self._complete_work(sid)

    def _wait_for_modifiers(self) -> None:
        deadline = time.monotonic() + 2
        while modifiers_down() and time.monotonic() < deadline:
            if self._work_cancel.wait(.02):
                raise RuntimeError("Cancelled.")

    def _tell(self, message: str) -> None:
        """What a shortcut did, or why it did nothing."""
        self.detail = message
        self.command = Outcome("key", message)

    def capture_keys(self, role: str) -> None:
        """Let the person press the keys for one setting."""
        with self._control:
            if role not in ROLES:
                raise ValueError("Choose which key to change.")
            if self._recording_active():
                raise ValueError("Finish the recording before changing a key.")
            settings = self._desired_settings
            chosen = {name: getattr(settings, name) for name in ROLES}
        self.capture.start(lambda name: objection(role, name, chosen))

    def _run_command(self, session, text, duration) -> bool:
        """Do what was asked for. False means it was ordinary dictation."""
        with self._control:
            if self._quitting or session.session_id != self._current_id or session.cancel.is_set():
                return True
            done = run_command(text, self.planner)
            if done is None:
                return False
            self.latest_text = text.strip()
            self._last_paste = None
            self.spoken_text = self.changed_by = ""
            # Nothing waits to be pasted, and the words stay available to copy.
            self._delivery_text, self._delivery_target, self._delivery_session_id = "", 0, 0
            self._recent_audio = None
            self.delivery_pending = False
            self.insertion_status, self.insertion_reason = "none", ""
            self.last_error = ""
            self.detail = done.message
            self.command = done
        session.audio_queue.clear()
        return True

    def undo_command(self, command_id) -> None:
        with self._control:
            done = self.command
            if done is None or done.id != command_id or done.undo is None:
                raise ValueError("There is nothing left to undo.")
            done.undo()
            self.command = None
            self.detail = "Undone."

    def correct_result(self, session_id, text) -> None:
        """Replace the last text with the person's own correction."""
        if not isinstance(text, str) or not text.strip() or len(text) > 60000:
            raise ValueError("Write some text first.")
        text = text.strip()
        with self._control:
            if self._working or self._quitting or self._updating:
                raise ValueError("Finish the current operation first.")
            if session_id != self._delivery_session_id or not self._delivery_text:
                raise ValueError("This transcript was replaced. Use the current transcript instead.")
            import pyperclip
            self.injector.cancel_restore()
            pyperclip.copy(text)
            self.latest_text = self._delivery_text = self._repeat_text = text
            self.command = None
            self.delivery_pending = False
            self.insertion_status, self.insertion_reason = "copied", ""
            self.detail = "Fixed and copied."
            try:
                self.history.correct(self._history_id, text)
            except Exception:
                self.storage_warning = "History could not be saved. Your corrected text is on the clipboard."

    def _save_history(self, text, duration, source, app=""):
        self._history_id = ""
        try:
            self._history_id = self.history.add(text, duration_seconds=duration, source=source, app=app)
            self.storage_warning = ""
        except Exception:
            self.storage_warning = "History could not be saved. Your completed text is still available to Copy."

    @staticmethod
    def _validate_transcript(session, text):
        if not isinstance(text, str) or len(text) > 100000:
            session.stop_reason = StopReason.RECOGNITION_FAILED
            raise IncompleteRecording("Recognition returned an invalid or oversized transcript. Your recording is available to retry.")

    def _record_metrics(self, event, **metrics):
        try:
            from voiceprompt.resources import memory_metrics
            process = getattr(self.transcriber, "_process", None)
            metrics.update(memory_metrics(getattr(process, "pid", 0)))
            self.diagnostics.record(event, **metrics)
            try:
                self.models.observe(self.settings.selected_model_id, metrics)
            except (OSError, ValueError):
                pass  # Optional model measurements never block dictation.
        except Exception:
            # Diagnostics must never hold the recording state or retain resources.
            logging.getLogger(__name__).warning("Performance diagnostics are unavailable")

    def check_microphone(self):
        with self._control:
            if self._working or self._quitting or self._updating:
                return
            sid = self._begin_work()
            self._preparation_cancelled = False
            self.detail = "Speak for three seconds to check your input level. No audio is saved."
            self.set_status("starting", sid)
            self._submit_work(sid, self._microphone_worker, sid)

    def _microphone_worker(self, sid):
        try:
            self.recorder.prepare()
            self.recorder.start()
            deadline = time.monotonic() + 3
            peak = 0.0
            while time.monotonic() < deadline and not self._quitting and not self._preparation_cancelled:
                peak = max(peak, self.recorder.level)
                time.sleep(0.02)
            self.recorder.stop(grace=False)
            self.detail = "Microphone works. Next, prepare the speech model." if peak > 0.005 else "Input is very quiet. Check the selected microphone and your distance."
            self.last_error = ""
        except Exception as exc:
            self._record_error(exc)
        finally:
            if self.recorder.is_recording:
                self.recorder.stop(grace=False)
            self._complete_work(sid)

    def retry_last(self) -> None:
        with self._control:
            if self._working or self._quitting or self._updating:
                return
            sid = self._begin_work()
            self._submit_work(sid, self._retry_worker, sid)

    def _retry_worker(self, sid: int) -> None:
        try:
            text = self.history.last()
            with self._control:
                if text and not self._quitting and sid == self._current_id:
                    self.latest_text = text
                    self.insertion_status = "copy"
                    self.detail = "Previous transcript ready. Use Copy to choose its destination."
        except Exception as exc:
            self._record_error(exc)
        finally:
            self._complete_work(sid)

    def toggle_startup(self) -> None:
        with self._control:
            settings = self._pending_settings or self.settings
            self.update_settings(replace(settings, startup_on_boot=not settings.startup_on_boot))

    def update_settings(self, settings: Settings) -> None:
        settings = validate_settings(settings, {})
        with self._control:
            if self._quitting:
                return
            self._desired_settings = copy.deepcopy(settings)
            self._settings_revision += 1
            revision = self._settings_revision
            if self._working:
                self._pending_settings = copy.deepcopy(settings)
                self.tray.refresh()
                return revision
            sid = self._begin_work()
            if self._needs_preparation(self.settings, settings):
                self.set_status("loading model", sid)
            self._submit_work(sid, self._apply_settings_worker, copy.deepcopy(settings), sid, revision)
            return revision

    _MODEL_SETTINGS = ("backend", "model", "streaming_model", "device", "compute_type", "cpu_threads",
                       "nemotron_device", "whisper_phrase_decoding", "selected_model_id",
                       "speech_source", "cloud_provider", "cloud_models", "cloud_language", "tanglish_style", "azure_resource")
    _CAPTURE_SETTINGS = ("microphone", "capture_mode", "noise_suppression")

    @staticmethod
    def _changed(old, new, names) -> bool:
        return any(getattr(old, name) != getattr(new, name) for name in names)

    def _needs_preparation(self, old: Settings, new: Settings) -> bool:
        return self._changed(old, new, self._MODEL_SETTINGS + self._CAPTURE_SETTINGS)

    def _apply_settings_worker(self, settings: Settings, sid: int, revision=None) -> None:
        was_ready, interrupted = self._ready, False
        try:
            old = self.settings
            settings.config_version = 8
            if (settings.backend, settings.model, settings.streaming_model) != (old.backend, old.model, old.streaming_model) and settings.selected_model_id == old.selected_model_id:
                settings.selected_model_id = legacy_model_id(settings)
            if settings.backend in ENGLISH_BACKENDS:
                settings.language = "en"
            settings.pill_position_x = old.pill_position_x
            settings.pill_position_y = old.pill_position_y
            if settings.startup_on_boot != old.startup_on_boot:
                set_startup(settings.startup_on_boot)
            model_changed = self._changed(old, settings, self._MODEL_SETTINGS)
            capture_changed = self._changed(old, settings, self._CAPTURE_SETTINGS)
            if model_changed:
                interrupted = True
                self.transcriber.close()
                local = settings.speech_source != "cloud" and settings.selected_model_id != 'none'
                runtime = self.models.runtime_settings(settings) if local else settings
                self.transcriber = self._new_transcriber(runtime)
                self._asset_identity = self._model_identity(runtime)
                self._ready = False
            elif settings.backend == "whisper" and settings.speech_source != "cloud":
                self.transcriber.update_options(settings.language, settings.beam_size, settings.vad_filter)
            if capture_changed:
                interrupted = True
                self.recorder.close()
                self.recorder = self._new_recorder(settings)
                self._ready = False
            with self._control:
                save_settings(settings)
                self.settings = settings
                self._applied_settings_revision = revision if revision is not None else self._settings_revision
            self.injector.cancel_restore()
            self.injector = self._new_injector(settings)
            self.history.limit = settings.max_history
            if self._changed(old, settings, ROLES):
                self.hotkey.stop()
                self.hotkey = self._new_hotkey(settings)
                if not os.environ.get("VOICEPROMPT_ACCEPTANCE_DIR"):
                    self.hotkey.start()
            if self._has_voice(settings) and not os.environ.get("VOICEPROMPT_ACCEPTANCE_DIR"):
                if model_changed and (was_ready or settings.preload_model and settings.onboarding_completed):
                    self._prepare()
                elif capture_changed and was_ready:
                    # The model is untouched, and may be resting to free memory.
                    self.recorder.prepare()
                    if settings.noise_suppression:
                        RNNoise().close()
                    self._ready = True
                elif not was_ready and settings.preload_model and settings.onboarding_completed:
                    self._prepare()
            self.last_error = ""
        except Exception as exc:
            # A full disk must not make a working microphone and model unusable.
            if interrupted:
                self._ready = False
            self._record_error(exc)
        finally:
            self._complete_work(sid)

    def update_pill_position(self, x: int, y: int) -> None:
        with self._control:
            self.settings.pill_position_x = x
            self.settings.pill_position_y = y
            save_settings(self.settings)

    def _new_hotkey(self, settings: Settings) -> PushToTalkHotkey:
        return PushToTalkHotkey(settings.hotkey, self._hotkey_pressed, self._hotkey_released,
                                on_cancel=self._hotkey_cancelled, can_cancel=self._recording_active,
                                shortcuts={settings.repaste_hotkey: self.paste_again, settings.undo_hotkey: self.undo_dictation,
                                           **({settings.prompt_hotkey: self._prompt_pressed, settings.edit_hotkey: self._edit_pressed} if settings.prompt_mode else {})})

    @staticmethod
    def _new_injector(settings: Settings) -> TextInjector:
        return TextInjector(preserve_clipboard=settings.preserve_clipboard, receipts=bool(settings.undo_hotkey))

    @staticmethod
    def _new_recorder(settings: Settings) -> PushToTalkRecorder:
        return PushToTalkRecorder(RecorderConfig(
            sample_rate=48000 if settings.noise_suppression else 16000,
            microphone=settings.microphone, capture_mode=settings.capture_mode, retain_audio=False,
        ))

    @staticmethod
    def _hotwords(settings: Settings) -> str:
        terms = []
        terms += [value.strip() for value in settings.replacements.values() if value.strip()]
        return ", ".join(dict.fromkeys(terms))

    def _record_error(self, exc: Exception) -> None:
        self.last_error = f"{type(exc).__name__}: {exc}"
        self.detail = self.last_error
        try:
            (config_dir() / "voiceprompt.log").write_text(traceback.format_exc(), encoding="utf-8")
        except OSError:
            pass
        self.tray.refresh()


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="VoicePrompt local push-to-talk dictation")
    preload = parser.add_mutually_exclusive_group()
    preload.add_argument("--preload", dest="preload", action="store_true", help="Warm the model at startup")
    preload.add_argument("--no-preload", dest="preload", action="store_false", help="Warm the model on the first hotkey press")
    parser.set_defaults(preload=None)
    return parser.parse_args()


def main() -> None:
    import sys

    if len(sys.argv) == 4 and sys.argv[1] == "--nemotron-worker":
        from voiceprompt.nemotron_process import run_worker

        run_worker(int(sys.argv[2]), sys.argv[3])
        return
    args = parse_args()
    with SingleInstance() as instance:
        if instance.already_running:
            return
        with ShutdownRequest() as shutdown:
            app = VoicePromptApp(preload_model=args.preload)
            app.shutdown_requested = shutdown.requested
            try:
                app.run()
            finally:
                app.quit()
                app._executor.shutdown(wait=True)


if __name__ == "__main__":
    main()
