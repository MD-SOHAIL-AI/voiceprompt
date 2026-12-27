from __future__ import annotations

import copy
import tempfile
import threading
import time
import unittest
from dataclasses import replace
from pathlib import Path
from unittest.mock import MagicMock, patch, ANY

from voiceprompt.config import Settings
from voiceprompt.main import VoicePromptApp
from voiceprompt.session import DictationSession, IncompleteRecording


class ApplicationTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        root = Path(directory.name)
        settings = Settings()
        for name, value in (
            ("load_settings", settings), ("startup_enabled", False), ("config_dir", root),
            ("history_path", root / "history.json"), ("save_settings", None),
            ("foreground_window", 123), ("is_terminal", False), ("clicked", False), ("is_voiceprompt_window", False), ("modifiers_down", False),
        ):
            p = patch(f"voiceprompt.main.{name}", return_value=value)
            p.start()
            self.addCleanup(p.stop)
        p = patch("voiceprompt.main.set_startup")
        p.start()
        self.addCleanup(p.stop)
        p = patch("voiceprompt.credentials.retire_cloud_credentials", return_value="")
        p.start()
        self.addCleanup(p.stop)
        for name in ("FloatingPill", "TrayApp", "PushToTalkHotkey", "TextInjector", "SoundFeedback"):
            p = patch(f"voiceprompt.main.{name}")
            p.start()
            self.addCleanup(p.stop)
        self.backend = MagicMock()
        self.backend.loaded_model = "base.en"
        self.backend.backend_name = "whisper"
        self.backend.fallback_reason = ""
        p = patch("voiceprompt.main.create_transcriber", return_value=self.backend)
        p.start()
        self.addCleanup(p.stop)
        recorder = MagicMock()
        recorder.host_api = "Test"
        recorder.fallback_reason = ""
        recorder.sample_rate = 16000
        p = patch("voiceprompt.main.PushToTalkRecorder", return_value=recorder)
        p.start()
        self.addCleanup(p.stop)
        # Controller tests use an available model without reading or hashing
        # weights in the developer's shared cache. ModelLibrary has its own
        # install, verification and missing-model tests with temporary assets.
        p = patch("voiceprompt.model_library.ModelLibrary", autospec=True)
        self.models = p.start().return_value
        self.addCleanup(p.stop)
        self.models.thread = None
        self.models.runtime_settings.side_effect = lambda settings, **kwargs: copy.deepcopy(settings)
        self.app = VoicePromptApp(preload_model=False)
        self.app.hotkey.pressed = False
        self.app._ready = True
        self.app.injector.inject.side_effect = lambda _, **kwargs: time.perf_counter()
        self.addCleanup(self.close_app)

    def close_app(self):
        self.app.quit()
        self.app._executor.shutdown(wait=True)

    def wait_idle(self):
        deadline = time.perf_counter() + 3
        while self.app._working and time.perf_counter() < deadline:
            time.sleep(0.01)
        self.assertFalse(self.app._working)

    def test_hotkey_release_is_nonblocking_and_inserts_exactly_once(self):
        entered = threading.Event()

        def run(session, *args, **kwargs):
            entered.set()
            session.release.wait(2)
            time.sleep(0.05)
            return "hello", 1.0

        with patch.object(DictationSession, "run", run):
            self.app.start_recording()
            self.assertTrue(entered.wait(2))
            started = time.perf_counter()
            self.app.stop_recording()
            self.assertLess(time.perf_counter() - started, 0.04)
            self.app.stop_recording()
            self.app.start_recording()  # ignored while finalization is in progress
            self.wait_idle()
        self.app.injector.inject.assert_called_once_with("hello", target_window=123, cancelled=ANY)
        self.assertEqual(self.app.history.last(), "hello")

    def test_failed_recording_clears_pending_and_does_not_block_update_after_discard(self):
        self.app.recorder.is_recording = False
        self.app._working = True
        self.app._current_id = 1
        self.app.insertion_status = 'pending'
        with patch.object(DictationSession, 'run', side_effect=IncompleteRecording('timeout')):
            self.app._dictation_worker(DictationSession(1), self.app.settings)
        self.app.discard_failed()
        self.assertNotEqual(self.app.insertion_status, 'pending')
        self.app.prepare_update()

    def test_success_retains_audio_for_explicit_retranscription(self):
        import numpy as np
        def run(session, *args, **kwargs):
            session.audio_queue.put(np.ones(1600, dtype=np.float32), 16000)
            session.request_release()
            return 'possibly short text', .1
        with patch.object(DictationSession, 'run', run):
            self.app.start_recording(); self.wait_idle()
        self.assertIsNotNone(self.app._recent_audio)
        self.assertEqual(self.app._delivery_text, 'possibly short text')

    def test_stale_paste_action_cannot_send_previous_transcript(self):
        self.app._delivery_session_id = 10
        self.app._delivery_text = 'current'
        with self.assertRaisesRegex(ValueError, 'replaced'): self.app.paste_result(9)
        self.app.injector.inject.assert_not_called()

    def test_deleting_selected_model_clears_readiness_without_preparing_another(self):
        self.app.models = MagicMock()
        self.app.models.delete.return_value = 100
        self.app.settings.selected_model_id = 'test-model'
        with patch.object(self.app, '_prepare') as prepare:
            self.assertEqual(self.app.delete_model('test-model', allow_shared=True), 100)
        self.assertEqual(self.app.settings.selected_model_id, 'none')
        self.assertFalse(self.app._ready)
        self.backend.close.assert_called_once()
        prepare.assert_not_called()

    def test_bad_replacement_keeps_previous_model_selection(self):
        old = self.app.settings.selected_model_id
        self.app.models = MagicMock()
        self.app.models.model.return_value = {'engine': 'whisper', 'variant': 'tiny.en'}
        self.app.models.runtime_settings.side_effect = ValueError('verification failed')
        self.app.select_model('replacement')
        self.wait_idle()
        self.assertEqual(self.app.settings.selected_model_id, old)
        self.assertIn('verification failed', self.app.last_error)

    def test_diagnostics_and_history_failures_do_not_block_dictation(self):
        def run(session, *args, **kwargs):
            session.request_release()
            return "recognized text", 1.0
        with patch.object(DictationSession, "run", run), \
             patch.object(self.app.diagnostics, "record", side_effect=OSError("disk full")), \
             patch.object(self.app.history, "add", side_effect=OSError("disk full")):
            self.app.start_recording()
            self.wait_idle()
        self.app.injector.inject.assert_called_once_with("recognized text", target_window=123, cancelled=ANY)
        self.assertTrue(self.app.storage_warning)
        self.assertTrue(self.app._ready)

    def test_failed_audio_thread_initialization_does_not_leave_busy_state(self):
        from concurrent.futures import ThreadPoolExecutor
        self.app._executor.shutdown(wait=True)
        def broken(): raise RuntimeError("COM failed")
        self.app._executor = ThreadPoolExecutor(max_workers=1, initializer=broken)
        self.app.start_recording()
        self.wait_idle()
        self.assertFalse(self.app._ready)
        self.assertIn("Restart", self.app.last_error)

    def test_capture_failure_invalidates_readiness_and_reopens_capture(self):
        def run(session, *args, **kwargs):
            from voiceprompt.state import StopReason
            session.stop_reason = StopReason.CAPTURE_FAILED
            raise IncompleteRecording("Microphone dropped frames")
        with patch.object(DictationSession, "run", run):
            self.app.start_recording()
            self.wait_idle()
        self.assertFalse(self.app._ready)
        self.app.recorder.close.assert_called()
        self.app.injector.inject.assert_not_called()

    def test_cancel_stays_responsive_while_clipboard_delivery_waits(self):
        entered, release = threading.Event(), threading.Event()
        def run(session, *args, **kwargs):
            session.request_release()
            return "completed text", 1.0
        def inject(text, **kwargs):
            entered.set()
            release.wait(2)
            if kwargs["cancelled"](): raise RuntimeError("cancelled")
            return time.perf_counter()
        self.app.injector.inject.side_effect = inject
        with patch.object(DictationSession, "run", run):
            self.app.start_recording()
            self.assertTrue(entered.wait(2))
            started = time.perf_counter()
            self.app.cancel_current()
            self.assertLess(time.perf_counter() - started, .5)
            release.set()
            self.wait_idle()
        self.assertEqual(self.app.insertion_status, "copy")

    def test_empty_retry_keeps_audio_and_validates_readiness(self):
        import numpy as np
        chunks = ((np.ones(1600, dtype=np.float32), 16000),)
        self.app._failed_audio = chunks
        self.app._ready = False
        with patch.object(DictationSession, "run", return_value=("", .1)):
            self.app.retry_failed()
            self.wait_idle()
        self.assertIs(self.app._failed_audio, chunks)
        self.assertTrue(self.app._ready)

    def test_retry_with_unavailable_model_keeps_audio_and_stays_unready(self):
        import numpy as np

        chunks = ((np.ones(1600, dtype=np.float32), 16000),)
        self.app._failed_audio = chunks
        self.models.runtime_settings.side_effect = ValueError("Download the selected model before dictating.")
        with patch.object(DictationSession, "run") as replay:
            self.app.retry_failed()
            self.wait_idle()
        replay.assert_not_called()
        self.backend.preload.assert_not_called()
        self.app.injector.inject.assert_not_called()
        self.assertIs(self.app._failed_audio, chunks)
        self.assertFalse(self.app._ready)
        self.assertIsNone(self.app._session)
        self.assertIn("Download the selected model", self.app.last_error)

    def test_pending_settings_patches_are_merged(self):
        from voiceprompt.desktop_sidecar import DesktopService
        service = DesktopService(self.app, MagicMock())
        self.app._working = True
        service.dispatch("settings.save", {"settings": {"backend": "moonshine"}})
        service.dispatch("settings.save", {"settings": {"sound_feedback": False}})
        self.assertEqual(self.app._pending_settings.backend, "moonshine")
        self.assertFalse(self.app._pending_settings.sound_feedback)

    def test_failed_paste_keeps_text_and_accepts_next_recording(self):
        def run(session, *args, **kwargs):
            session.request_release()
            return "recognized text", 1.0
        self.app.injector.inject.side_effect = RuntimeError("blocked")
        with patch.object(DictationSession, "run", run):
            self.app.start_recording()
            self.wait_idle()
        self.assertEqual(self.app.latest_text, "recognized text")
        self.assertEqual(self.app.insertion_status, "copy")
        self.assertTrue(self.app._ready)

    def test_settings_wait_for_recording_and_do_not_replace_session_backend(self):
        entered = threading.Event()
        finish = threading.Event()

        def run(session, *args, **kwargs):
            entered.set()
            session.release.wait(2)
            finish.wait(2)
            return "hello", 1.0

        with patch.object(DictationSession, "run", run):
            self.app.start_recording()
            self.assertTrue(entered.wait(2))
            self.app.update_settings(replace(self.app.settings, beam_size=1))
            self.assertEqual(self.app.settings.beam_size, 3)
            self.backend.update_options.assert_not_called()
            self.app.stop_recording()
            finish.set()
            self.wait_idle()
        self.assertEqual(self.app.settings.beam_size, 1)
        self.backend.update_options.assert_called_once_with("en", 1, True)

    def test_held_modifier_does_not_block_future_recordings(self):
        def run(session, *args, **kwargs):
            session.request_release()
            return "all words", 1.0

        with patch.object(DictationSession, "run", run), \
             patch("voiceprompt.main.modifiers_down", return_value=True), \
             patch("voiceprompt.main.time.monotonic", side_effect=[10.0, 13.0]):
            self.app.start_recording()
            self.wait_idle()
        self.app.injector.inject.assert_not_called()
        self.assertEqual(self.app.latest_text, "all words")
        self.assertEqual(self.app.insertion_status, "copy")
        self.assertIn("modifiers", self.app.detail)

    def test_empty_recognition_keeps_audio_available_to_retry(self):
        import numpy as np

        def run(session, *args, **kwargs):
            session.audio_queue.put(np.ones(16000, dtype=np.float32), 16000)
            session.request_release()
            return "", 1.0

        with patch.object(DictationSession, "run", run):
            self.app.start_recording()
            self.wait_idle()
        self.assertIsNotNone(self.app._failed_audio)
        self.assertIn("Retry", self.app.detail)
        self.app.injector.inject.assert_not_called()

    def test_idle_model_is_released_only_after_the_chosen_quiet_time(self):
        self.backend.asleep = False
        quiet = self.app._idle_since + 15 * 60
        self.assertFalse(self.app.release_idle_model(quiet - 1))
        self.app._working = True
        self.assertFalse(self.app.release_idle_model(quiet + 1))
        self.app._working = False
        self.app.settings.idle_unload_minutes = 0
        self.assertFalse(self.app.release_idle_model(quiet + 1))
        self.backend.sleep.assert_not_called()
        self.app.settings.idle_unload_minutes = 15
        self.assertTrue(self.app.release_idle_model(quiet + 1))
        self.backend.sleep.return_value.assert_called_once()
        self.assertTrue(self.app._ready)
        self.backend.asleep = True
        self.assertFalse(self.app.release_idle_model(quiet + 2))

    def test_recording_starts_at_once_while_a_resting_model_reloads(self):
        self.backend.asleep = True
        self.backend.loaded_model = ""
        seen = []
        def run(session, *args, **kwargs):
            seen.append((session.waking, session.finalization_timeout))
            kwargs["on_progress"](3.0, 3.0, False)
            seen.append(self.app.detail)
            session.metrics["session_setup_seconds"] = 4
            kwargs["on_progress"](5.0, 5.0, False)
            seen.append(self.app.detail)
            session.request_release()
            return "all words", 1.0
        with patch.object(DictationSession, "run", run):
            self.app.start_recording()
            self.wait_idle()
        self.assertEqual(seen[0], (True, 180.0))
        self.assertIn("words are being kept", seen[1])
        self.assertIn("behind", seen[2])
        self.backend.preload.assert_not_called()
        self.app.injector.inject.assert_called_once()

    def test_cancelled_recording_stays_ready_and_reloads_in_the_background(self):
        from voiceprompt.state import StopReason
        self.backend.prepared = True
        reloaded = threading.Event()
        self.backend.wake.side_effect = reloaded.set
        def run(session, *args, **kwargs):
            session.cancel.wait(2)
            session.stop_reason = StopReason.CANCELLED
            raise IncompleteRecording("Recording cancelled.")
        with patch.object(DictationSession, "run", run):
            self.app.start_recording()
            self.app.cancel_current()
            self.wait_idle()
        self.assertTrue(reloaded.wait(2))
        self.assertTrue(self.app._ready)
        self.assertEqual(self.app.last_error, "")
        self.assertEqual(self.app.status, "ready")
        self.assertIsNone(self.app._failed_audio)

    def test_failed_recognition_is_not_treated_as_a_cancel(self):
        import numpy as np
        from voiceprompt.state import StopReason
        self.backend.prepared = True
        def run(session, *args, **kwargs):
            session.audio_queue.put(np.ones(1600, dtype=np.float32), 16000)
            session.stop_reason = StopReason.RECOGNITION_FAILED
            session.cancel.set()  # DictationSession.run does this for every failure.
            raise IncompleteRecording("Recognition failed.")
        with patch.object(DictationSession, "run", run):
            self.app.start_recording(); self.wait_idle()
        self.assertFalse(self.app._ready)  # The next press must not discard the kept recording.
        self.assertIsNotNone(self.app._failed_audio)
        self.assertEqual(self.app.status, "error")
        self.backend.wake.assert_not_called()

    def test_cancel_invalidates_readiness_after_worker_is_interrupted(self):
        self.app.cancel_current()
        self.assertFalse(self.app._ready)

    def test_quit_cancels_pending_insertion(self):
        entered = threading.Event()
        finish = threading.Event()

        def run(session, *args, **kwargs):
            entered.set()
            finish.wait(2)
            return "must not paste", 1.0

        with patch.object(DictationSession, "run", run):
            self.app.start_recording()
            self.assertTrue(entered.wait(2))
            self.app.quit()
            finish.set()
            self.app._executor.shutdown(wait=True)
        self.app.injector.inject.assert_not_called()

    def test_incomplete_audio_never_reaches_clipboard_or_history(self):
        with patch.object(DictationSession, "run", side_effect=IncompleteRecording("queue overflow")):
            self.app.start_recording()
            self.wait_idle()
        self.app.injector.inject.assert_not_called()
        self.assertEqual(self.app.history.last(), "")
        self.assertIn("queue overflow", self.app.last_error)

    def test_retry_can_be_cancelled_without_saving_incomplete_text(self):
        import numpy as np

        self.app._failed_audio = ((np.ones(1600, dtype=np.float32), 16000),)
        entered = threading.Event()
        finish = threading.Event()

        def replay(session, *args, **kwargs):
            entered.set()
            self.assertTrue(finish.wait(2))
            return "must not be saved", 0.1

        with patch.object(DictationSession, "run", replay):
            self.app.retry_failed()
            self.assertIsNotNone(self.app._session)
            self.assertTrue(entered.wait(2))
            self.app.cancel_current()
            finish.set()
            self.wait_idle()

        self.assertEqual(self.app.history.last(), "")
        self.assertEqual(self.app.latest_text, "")
        self.assertIsNone(self.app._session)

    def test_stale_worker_cannot_override_new_status(self):
        self.app._current_id = 3
        self.app.status = "recording"
        self.app.set_status("ready", session_id=2)
        self.app._complete_work(2)
        self.assertEqual(self.app.status, "recording")

    def test_sound_cues_ignore_disabled_cancelled_and_stale_sessions(self):
        self.app._current_id = 3
        session = DictationSession(3)
        self.app._recording_cue("start", session, self.app.settings)
        self.app.sounds.play.assert_called_once_with("start", "classic")
        self.app.sounds.play.reset_mock()
        self.app._recording_cue("stop", session, replace(self.app.settings, sound_feedback=False))
        self.app._recording_cue("start", DictationSession(2), self.app.settings)
        session.cancel.set()
        self.app._recording_cue("stop", session, self.app.settings)
        self.app.sounds.play.assert_not_called()

    def test_reminder_audio_is_deferred_during_dictation_and_stopped_before_capture(self):
        self.app.recorder.is_recording = False
        self.assertTrue(self.app._play_reminder_sound())
        self.app.sounds.play.assert_called_once_with("reminder")
        self.app.sounds.play.reset_mock()
        self.app._session = DictationSession(1)
        self.assertFalse(self.app._play_reminder_sound())
        self.app.sounds.play.assert_not_called()
        self.app._session = None
        with patch.object(DictationSession, "run", return_value=("", 0)):
            self.app.start_recording()
            self.wait_idle()
        self.app.sounds.stop.assert_called_once()

    def test_words_that_land_are_heard_once(self):
        self.app._landed(self.app.settings)
        self.app.sounds.play.assert_called_once_with("win", "classic")
        self.app.stats.moment = {"id": "a", "kind": "words"}
        self.app._landed(self.app.settings)
        self.app.sounds.play.assert_called_with("big", "classic")
        self.app._landed(self.app.settings)
        self.app.sounds.play.assert_called_with("win", "classic")
        self.app.sounds.play.reset_mock()
        for off in ({"sound_feedback": False}, {"win_sounds": False}):
            self.app._landed(replace(self.app.settings, **off))
        self.app.sounds.play.assert_not_called()

    def test_everyday_settings_leave_a_resting_model_alone(self):
        self.app.update_settings(replace(self.app.settings, sound_feedback=False, max_history=5))
        self.assertNotEqual(self.app.status, "loading model")
        self.wait_idle()
        self.backend.preload.assert_not_called()
        self.backend.close.assert_not_called()
        self.assertTrue(self.app._ready)
        self.assertFalse(self.app.settings.sound_feedback)

    def test_changing_the_microphone_reopens_only_the_microphone(self):
        self.app.update_settings(replace(self.app.settings, microphone="Headset"))
        self.wait_idle()
        self.app.recorder.prepare.assert_called_once()
        self.backend.preload.assert_not_called()
        self.assertTrue(self.app._ready)

    def test_a_failed_save_keeps_dictation_working(self):
        with patch("voiceprompt.main.save_settings", side_effect=OSError("disk full")):
            self.app.update_settings(replace(self.app.settings, max_history=5))
            self.wait_idle()
        self.assertTrue(self.app._ready)
        self.assertIn("disk full", self.app.last_error)

    def test_first_run_does_not_load_a_model_that_was_never_chosen(self):
        self.app._ready = False
        self.app.settings.onboarding_completed = False
        self.app.update_settings(replace(self.app.settings, microphone="Headset"))
        self.wait_idle()
        self.backend.preload.assert_not_called()
        self.assertEqual(self.app.last_error, "")

    def test_escape_cancels_only_while_listening(self):
        self.assertFalse(self.app._recording_active())
        self.app._hotkey_cancelled()
        self.assertTrue(self.app._ready)
        self.app._session = session = DictationSession(1)
        self.assertTrue(self.app._recording_active())
        self.app._hotkey_cancelled()
        self.assertTrue(session.cancel.is_set())
        self.assertFalse(self.app._recording_active())
        self.app._session = None

    def dictate(self, text, settings=None, **session):
        self.app._working, self.app._current_id = True, self.app._current_id + 1
        current = DictationSession(self.app._current_id)
        for name, value in session.items():
            setattr(current, name, value)
        self.app._session = current
        with patch.object(DictationSession, "run", return_value=(text, 2.0)):
            self.app._dictation_worker(current, settings or self.app.settings)

    def pasted(self, text="hello there"):
        self.app.hotkey.touched = 0
        self.app.injector.receipt = threading.Event()
        self.app.injector.receipt.set()
        self.dictate(text, target_window=123, released_at=time.perf_counter())
        self.assertEqual(self.app.insertion_status, "sent")

    def undo(self):
        with patch("voiceprompt.main.undo_shortcut") as shortcut, patch("voiceprompt.main.clicked", return_value=False):
            self.app.undo_dictation()
            self.wait_idle()
        return shortcut.call_count

    def test_undo_takes_back_the_last_dictation_once(self):
        self.pasted()
        self.assertEqual(self.undo(), 1)
        self.assertEqual((self.app.insertion_status, self.app.latest_text), ("removed", "hello there"))
        self.assertEqual(self.app.history.last(), "hello there")
        self.assertEqual(self.undo(), 0)
        self.assertEqual(self.app.command.message, "There is no dictation to undo.")

    def test_undo_leaves_everything_alone_when_in_doubt(self):
        def typed(): self.app.hotkey.touched += 1
        def moved(): self.app._last_paste.window = 456
        def unread(): self.app._last_paste.receipt = threading.Event()
        def unknown(): self.app._last_paste.receipt = None
        def terminal(): self.app._last_paste.terminal = True
        def later(): self.app._last_paste.at -= 301
        def rebound(): self.app.hotkey = MagicMock(touched=0, pressed=False)
        for change in (typed, moved, unread, unknown, terminal, later, rebound):
            with self.subTest(change.__name__):
                self.pasted()
                change()
                self.assertEqual(self.undo(), 0)
                self.assertIn("othing was removed", self.app.command.message)
                self.assertEqual(self.app.insertion_status, "sent")
        self.pasted()
        with patch("voiceprompt.main.undo_shortcut") as shortcut, patch("voiceprompt.main.clicked", return_value=True):
            self.app.undo_dictation()
            self.wait_idle()
        shortcut.assert_not_called()

    def test_undo_takes_back_a_spoken_command_first(self):
        self.pasted()
        self.dictate("Start a 25 minute timer.", commands=True)
        self.assertEqual(self.undo(), 0)
        self.assertEqual(self.app.command.message, "Undone.")
        self.assertEqual(self.undo(), 0)

    def test_paste_again_uses_the_window_in_front(self):
        self.app.paste_again()
        self.assertEqual(self.app.command.message, "There is no text to paste yet.")
        self.pasted()
        self.dictate("Start a 25 minute timer.", commands=True)
        self.app.injector.inject.reset_mock()
        with patch("voiceprompt.main.foreground_window", return_value=789):
            self.app.paste_again()
            self.wait_idle()
        self.app.injector.inject.assert_called_once_with("hello there", target_window=789, cancelled=ANY)
        self.assertEqual(self.app._last_paste.window, 789)
        with patch("voiceprompt.main.is_voiceprompt_window", return_value=True):
            self.app.paste_again()
        self.app.injector.inject.assert_called_once()

    def test_choosing_a_key_knows_the_other_keys(self):
        self.app.capture = MagicMock()
        self.app.capture_keys("undo_hotkey")
        allowed = self.app.capture.start.call_args.args[0]
        self.assertEqual(allowed("ctrl+alt+z"), "")
        self.assertTrue(allowed("ctrl+win"))
        with self.assertRaises(ValueError):
            self.app.capture_keys("volume")
        self.app._session = DictationSession(1)
        with self.assertRaises(ValueError):
            self.app.capture_keys("hotkey")
        self.app._session = None

    def test_a_command_is_done_and_never_pasted_or_saved(self):
        self.dictate("Start a 25 minute timer.", commands=True)
        self.assertEqual(self.app.command.message, "Timer started for 25 minutes")
        self.assertEqual(self.app.latest_text, "Start a 25 minute timer.")
        self.app.injector.inject.assert_not_called()
        self.assertEqual(self.app.history.load(), [])
        self.assertFalse(self.app.delivery_pending)
        with self.assertRaises(ValueError):
            self.app.undo_command("something else")
        self.app.undo_command(self.app.command.id)
        self.assertEqual(self.app.planner.store.get("timer", "active")["status"], "cancelled")
        self.assertIsNone(self.app.command)

    def test_the_same_words_said_to_another_app_are_only_text(self):
        self.dictate("Start a 25 minute timer.", target_window=123, target={"name": "Notepad", "kind": "other"})
        self.assertIsNone(self.app.command)
        self.assertIsNone(self.app.planner.store.get("timer", "active"))
        self.app.injector.inject.assert_called_once()
        self.assertEqual(self.app.history.load()[0].app, "Notepad")

    def test_ordinary_words_in_our_own_window_wait_to_be_copied(self):
        self.dictate("This is only a note.", commands=True)
        self.assertIsNone(self.app.command)
        self.assertTrue(self.app.delivery_pending)
        self.assertEqual(self.app.history.last(), "This is only a note.")

    def test_style_and_shortcut_reach_the_app_and_keep_the_spoken_words(self):
        settings = replace(self.app.settings, snippets={"my address": "12 Lake Road"},
                           writing_styles={**self.app.settings.writing_styles, "chat": "relaxed"})
        target = {"target_window": 123, "target": {"name": "Slack", "kind": "chat"}}
        self.dictate("See you there.", settings, **target)
        self.assertEqual(self.app.injector.inject.call_args.args[0], "See you there")
        self.assertEqual((self.app.spoken_text, self.app.changed_by), ("See you there.", "Relaxed for Slack"))
        self.dictate("My address.", settings, **target)
        self.assertEqual(self.app.injector.inject.call_args.args[0], "12 Lake Road")
        self.assertEqual(self.app.spoken_text, "My address.")

    def test_a_correction_replaces_the_last_text_everywhere(self):
        self.dictate("Open the jason file.", target_window=123)
        with patch.dict("sys.modules", {"pyperclip": MagicMock()}) as modules:
            with self.assertRaises(ValueError):
                self.app.correct_result(999, "x")
            with self.assertRaises(ValueError):
                self.app.correct_result(self.app._delivery_session_id, "  ")
            self.app.correct_result(self.app._delivery_session_id, "Open the JSON file.")
            modules["pyperclip"].copy.assert_called_once_with("Open the JSON file.")
        self.assertEqual(self.app.latest_text, "Open the JSON file.")
        self.assertEqual([item.text for item in self.app.history.load()], ["Open the JSON file."])
        self.assertEqual(self.app.insertion_status, "copied")

    def test_completed_dictation_counts_towards_today(self):
        with patch.object(DictationSession, "run", return_value=("three little words", 1.5)):
            self.app.start_recording()
            self.wait_idle()
        self.assertEqual(self.app.stats.snapshot(), {"words": 3, "recordings": 1, "seconds": 1.5, "streak": 1, "streakToday": True})

    def test_nemotron_device_change_reloads_and_warms_the_backend(self):
        self.app.settings = replace(self.app.settings, backend="nemotron", nemotron_device="vulkan")
        self.app.update_settings(replace(self.app.settings, nemotron_device="cpu", language="auto"))
        self.wait_idle()
        self.backend.close.assert_called_once()
        self.backend.preload.assert_called_once()
        self.assertEqual(self.app.settings.backend, "nemotron")
        self.assertEqual(self.app.settings.nemotron_device, "cpu")
        self.assertEqual(self.app.settings.language, "en")
