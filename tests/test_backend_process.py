import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

import numpy as np

from voiceprompt.backend_process import ManagedTranscriber
from voiceprompt.config import Settings
from voiceprompt.resources import Manners


class BackendProcessTests(unittest.TestCase):
    def test_stale_connection_failure_cannot_interrupt_a_replacement(self):
        worker = ManagedTranscriber(Settings())
        old, replacement = Mock(), Mock()
        worker._connection = replacement
        with patch.object(worker, "interrupt") as interrupt:
            worker._interrupt_connection(old)
            interrupt.assert_not_called()

    def test_ten_ms_frames_are_batched_without_losing_final_samples(self):
        worker = ManagedTranscriber(Settings(backend="nemotron"))
        with patch.object(worker, "_exchange", return_value="all words") as exchange:
            worker.begin_session()
            audio = np.arange(16007, dtype=np.float32)
            for offset in range(0, len(audio), 160):
                worker.accept_audio(audio[offset:offset + 160])
            self.assertEqual(worker.finish_session(), "all words")
            self.assertEqual(worker.finish_session(), "")
        sent = [c.args[1].copy() for c in exchange.call_args_list if c.args[0] == "accept_audio"]
        self.assertEqual([len(a) for a in sent], [1600] * 10 + [7])
        np.testing.assert_array_equal(np.concatenate(sent), audio)
        self.assertEqual([c.args[0] for c in exchange.call_args_list][-1], "finish_session")

    def test_abort_clears_pending_audio_before_the_next_session(self):
        worker = ManagedTranscriber(Settings())
        with patch.object(worker, "_exchange", return_value="fresh") as exchange:
            worker.begin_session()
            worker.accept_audio(np.ones(71, dtype=np.float32))
            worker.abort_session()
            worker.begin_session()
            worker.accept_audio(np.full(23, 2, dtype=np.float32))
            worker.finish_session()
        sent = [c.args[1] for c in exchange.call_args_list if c.args[0] == "accept_audio"]
        self.assertEqual(len(sent), 1)
        np.testing.assert_array_equal(sent[0], np.full(23, 2, dtype=np.float32))

    def test_source_launch_monitors_the_model_interpreter_not_venv_redirector(self):
        worker = ManagedTranscriber(Settings())
        parent, child = Mock(), Mock()
        child.fileno.return_value = 123
        with patch("voiceprompt.backend_process.mp.Pipe", return_value=(parent, child)), \
             patch("voiceprompt.backend_process.os.set_handle_inheritable"), \
             patch("voiceprompt.backend_process.subprocess.Popen") as start:
            worker._start()
        command = start.call_args.args[0]
        self.assertEqual(command[0], getattr(sys, "_base_executable", sys.executable))
        self.assertEqual(command[1], "-c")
        self.assertIn("run_worker(123)", command[2])
        self.assertIn("sys.path", command[2])

    def test_process_exit_is_a_recoverable_error(self):
        worker = ManagedTranscriber(Settings())
        with patch("voiceprompt.backend_process.subprocess.Popen", wraps=subprocess.Popen) as start:
            worker._start()
        process = worker._process
        process.terminate()
        process.wait(timeout=10)
        with self.assertRaisesRegex(RuntimeError, "worker stopped"):
            worker._exchange("describe", timeout=3)
        self.assertIsNone(worker._process)
        self.assertEqual(worker.loaded_model, "")

    def resting(self, settings=None):
        """A prepared worker with a fake process, so no engine is loaded."""
        worker = ManagedTranscriber(settings or Settings())
        calls = []
        def start():
            calls.append("start")
            worker._process, worker._connection = Mock(), Mock()
            worker._process.poll.return_value = None
        def exchange(command, argument=None, timeout=30):
            calls.append(command)
            if command == "preload": worker.loaded_model = "model"
            return "text" if command == "finish_session" else None
        for name, value in (("_start_locked", start), ("_exchange", exchange)):
            p = patch.object(worker, name, side_effect=value)
            p.start()
            self.addCleanup(p.stop)
        worker.preload()
        calls.clear()
        return worker, calls

    def test_sleep_frees_the_worker_and_the_next_session_reloads_it(self):
        worker, calls = self.resting()
        process = worker._process
        self.assertFalse(worker.asleep)
        finish = worker.sleep()
        self.assertTrue(worker.asleep)
        self.assertIsNone(worker._process)
        process.terminate.assert_not_called()  # Detached first, so a new recording never waits.
        finish()
        process.terminate.assert_called_once()
        self.assertIsNone(worker.sleep())
        worker.begin_session()
        self.assertEqual(calls, ["start", "preload", "begin_session"])
        self.assertFalse(worker.asleep)
        worker.begin_session()
        self.assertEqual(calls[-1], "begin_session")
        self.assertEqual(calls.count("preload"), 1)

    def test_worker_lost_while_idle_is_replaced_before_recognition(self):
        worker, calls = self.resting()
        worker._process.poll.return_value = 1
        worker.begin_session()
        self.assertEqual(calls, ["start", "preload", "begin_session"])

    def test_active_recording_and_closed_worker_never_sleep_or_wake(self):
        worker, calls = self.resting()
        worker.begin_session()
        self.assertIsNone(worker.sleep())
        worker.close()
        calls.clear()
        worker.wake()
        self.assertEqual(calls, [])
        self.assertFalse(worker.prepared)

    def test_a_graphics_crash_reloads_the_model_on_the_cpu_once(self):
        for backend in ("cohere", "nemotron"):
            with self.subTest(backend=backend):
                worker = ManagedTranscriber(Settings(backend=backend))
                devices = []
                def start():
                    devices.append(worker.settings.nemotron_device)
                    worker._process, worker._connection = Mock(), Mock()
                    worker._process.poll.return_value = None
                    if devices[-1] == "vulkan" or crash_everywhere:
                        worker._connection.poll.side_effect = BrokenPipeError
                    else:
                        worker._connection.recv.return_value = ("ok", None, "nano-cpu", "")
                crash_everywhere = False
                with patch.object(worker, "_start_locked", side_effect=start):
                    worker.preload()
                    self.assertEqual(devices, ["vulkan", "cpu"])
                    self.assertIn("using the CPU", worker.fallback_reason)
                    self.assertTrue(worker.prepared)
                    crash_everywhere = True
                    worker.interrupt()
                    with self.assertRaisesRegex(RuntimeError, "worker stopped"):
                        worker.preload()
                    self.assertEqual(devices, ["vulkan", "cpu", "cpu"])

    def test_cancelling_preparation_is_not_mistaken_for_a_graphics_crash(self):
        worker = ManagedTranscriber(Settings(backend="cohere"))
        def start():
            worker._process, worker._connection = Mock(), Mock()
            def cancelled(*args):
                worker.interrupt()
                raise OSError("closed")
            worker._connection.poll.side_effect = cancelled
        with patch.object(worker, "_start_locked", side_effect=start) as started:
            with self.assertRaises(RuntimeError): worker.preload()
        self.assertEqual(started.call_count, 1)
        self.assertEqual(worker.settings.nemotron_device, "vulkan")

    def test_interrupt_terminates_and_reaps_the_worker(self):
        worker = ManagedTranscriber(Settings())
        worker._start()
        process = worker._process
        worker.interrupt()
        self.assertIsNotNone(process.poll())
        self.assertIsNone(worker._connection)
        worker.interrupt()

    def test_the_worker_makes_way_only_while_it_keeps_up(self):
        changes = []
        worker, second = Manners(changes.append), np.zeros(16000)
        def call(command, seconds=0.0, argument=None):
            worker.before(command)
            worker.after(command, seconds, argument)
        call("preload")
        self.assertEqual(changes, [])
        call("begin_session")
        for _ in range(5): call("accept_audio", 0.3, second)
        self.assertEqual(changes, [True])
        call("accept_audio", 1.6, second)  # Too slow: the words come first.
        self.assertEqual(changes, [True, False])
        call("accept_audio", 1.0, second)
        self.assertEqual(changes, [True, False])
        call("accept_audio", 0.2, second)
        self.assertEqual(changes, [True, False, True])
        worker.before("finish_session")  # Before the last words, not after them.
        self.assertEqual(changes, [True, False, True, False])
