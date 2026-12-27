import tempfile
import types
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

import numpy as np

from voiceprompt import compare, graphics
from voiceprompt.backend_process import ManagedTranscriber
from voiceprompt.config import Settings
from voiceprompt.main import VoicePromptApp


class WordTests(unittest.TestCase):
    def test_only_words_count_as_mistakes(self):
        self.assertEqual(graphics.mistakes("Hello, WORLD.", "hello world"), 0)
        self.assertEqual(graphics.mistakes("i sat on the", "i sit on the mat"), 2)
        self.assertEqual(graphics.mistakes("", "all three gone"), 3)
        self.assertEqual(graphics.mistakes("invented", ""), 1)

    def test_a_few_words_may_differ_but_not_many(self):
        for model, known in graphics.KNOWN.items():
            with self.subTest(model):
                graphics.check(model, known)
                graphics.check(model, known.replace("mother", "my mother"))
                for wrong in ("", known[:len(known) // 2], "zzz " * 40):
                    with self.assertRaises(graphics.GraphicsMistakes): graphics.check(model, wrong)
        with patch.object(graphics, "checking", False): graphics.check("nemotron", "zzz")


class TrustTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.path = Path(directory.name) / "graphics-check.json"

    def trust(self, chip="Radeon 31.0"): return graphics.Trust(self.path, chip=lambda: chip)

    def test_findings_last_until_the_driver_or_the_engine_changes(self):
        self.assertEqual(self.trust().level("engine 1"), "full")
        self.trust().remember("engine 1", "cpu")
        self.assertEqual(self.trust().level("engine 1"), "cpu")
        self.assertEqual(self.trust().level("engine 2"), "full")
        self.assertEqual(self.trust("Radeon 32.0").level("engine 1"), "full")
        self.trust().remember("engine 1", "full")
        self.assertEqual(self.trust().level("engine 1"), "full")

    def test_a_damaged_file_means_that_nothing_is_known(self):
        for content in ("{", "[]", '{"chip": "Radeon 31.0", "levels": 3}', '{"chip": "Radeon 31.0", "levels": {"engine 1": "magic"}}'):
            self.path.write_text(content, encoding="utf-8")
            self.assertEqual(self.trust().level("engine 1"), "full")


class LadderTests(unittest.TestCase):
    """Every load goes through the full way, the careful one and the processor."""

    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.trust = graphics.Trust(Path(directory.name) / "graphics-check.json", chip=lambda: "chip")
        patcher = patch.object(graphics, "trust", return_value=self.trust)
        patcher.start()
        self.addCleanup(patcher.stop)

    def worker(self, good, settings=None, crash=()):
        worker, tried = ManagedTranscriber(settings or Settings(backend="nemotron")), []
        def start():
            way = "cpu" if worker.settings.nemotron_device == "cpu" else worker._level
            tried.append(way)
            worker._process, worker._connection = Mock(), Mock()
            worker._process.poll.return_value = None
            if way in crash: worker._connection.recv.side_effect = EOFError
            else: worker._connection.recv.return_value = ("ok", None, f"model-{way}", "") if way in good else ("error", "GraphicsMistakes")
        patcher = patch.object(worker, "_start_locked", side_effect=start)
        patcher.start()
        self.addCleanup(patcher.stop)
        return worker, tried

    def test_a_chip_that_is_right_is_used_as_it_is(self):
        worker, tried = self.worker({"full"})
        worker.preload()
        self.assertEqual((tried, worker.fallback_reason), (["full"], ""))

    def test_the_careful_way_is_tried_before_the_processor_and_remembered(self):
        worker, tried = self.worker({"careful", "cpu"})
        worker.preload()
        self.assertEqual((tried, worker.loaded_model), (["full", "careful"], "model-careful"))
        again, tried = self.worker({"careful", "cpu"})
        again.preload()
        self.assertEqual(tried, ["careful"])

    def test_the_processor_takes_over_and_says_why(self):
        worker, tried = self.worker({"cpu"})
        worker.preload()
        self.assertEqual(tried, ["full", "careful", "cpu"])
        self.assertIn("graphics chip isn't reliable", worker.fallback_reason)
        again, tried = self.worker({"cpu"})
        again.preload()
        self.assertEqual(tried, ["cpu"])
        self.assertIn("graphics chip isn't reliable", again.fallback_reason)

    def test_a_crash_goes_straight_to_the_processor(self):
        worker, tried = self.worker({"cpu"}, crash={"full"})
        worker.preload()
        self.assertEqual(tried, ["full", "cpu"])
        self.assertEqual(self.trust.level(graphics.engine("nemotron")), "full")

    def test_other_models_and_the_processor_are_left_alone(self):
        self.trust.remember(graphics.engine("nemotron"), "cpu")
        self.assertEqual(ManagedTranscriber(Settings(backend="parakeet")).fallback_reason, "")
        self.assertEqual(ManagedTranscriber(Settings(backend="nemotron", nemotron_device="cpu"))._graphics_failure, "")

    def test_only_the_careful_way_sets_the_careful_switches(self):
        for level, careful in (("full", False), ("careful", True)):
            worker = ManagedTranscriber(Settings(backend="nemotron"))
            worker._level = level
            with patch("voiceprompt.backend_process.mp.Pipe", return_value=(Mock(), Mock(fileno=lambda: 5))), \
                 patch("voiceprompt.backend_process.os.set_handle_inheritable", create=True), \
                 patch("voiceprompt.backend_process.subprocess.STARTUPINFO", Mock, create=True), \
                 patch("voiceprompt.backend_process.subprocess.CREATE_NO_WINDOW", 0, create=True), \
                 patch("voiceprompt.backend_process.subprocess.Popen") as start:
                worker._start()
            environment = start.call_args.kwargs["env"]
            self.assertEqual(environment is not None and environment.get("GGML_VK_DISABLE_FUSION") == "1", careful)

    def test_a_comparison_ignores_what_was_found_before(self):
        self.trust.remember(graphics.engine("nemotron"), "cpu")
        settings = Settings(backend="nemotron")
        settings.graphics_check, settings.graphics_level = False, "careful"
        worker = ManagedTranscriber(settings)
        self.assertEqual((worker._level, worker.settings.nemotron_device), ("careful", "vulkan"))


RIGHT = "the quick brown fox jumps over the lazy dog and runs back home to sleep"
WRONG = "the quack crown box jumps other the hazy fog and rins black foam too sheep"


class Reader:
    """A model that writes what the test says for each way."""
    def __init__(self, settings, replies, log):
        self.way = settings.graphics_level
        self.device = settings.nemotron_device
        self.replies, self.log, self.heard = replies, log, 0
        self.loaded_model = f"model-{self.device}"
    def preload(self): self.log.append(("load", self.way, self.device))
    def begin_session(self, hotwords): pass
    def accept_audio(self, audio): self.heard += len(audio)
    def finish_session(self):
        reply = self.replies[self.way]
        if isinstance(reply, Exception): raise reply
        if reply is None: self.loaded_model = "model-cpu"; return RIGHT
        return reply
    def close(self): self.log.append(("close", self.way, self.heard))


class ComparisonTests(unittest.TestCase):
    def compare(self, replies, cancelled=lambda: False):
        self.log, comparison = [], compare.Comparison("recording")
        audio = np.zeros(16050, np.float32)
        level = compare.run(comparison, Settings(backend="nemotron"), audio, cancelled=cancelled,
                            create=lambda settings: Reader(settings, replies, self.log))
        compare.verdict(comparison, level)
        return level, comparison.public()

    def test_the_same_words_keep_the_graphics_chip(self):
        level, shown = self.compare({"cpu": RIGHT, "full": RIGHT})
        self.assertEqual((level, shown["state"], [row["way"] for row in shown["rows"]]), ("full", "done", ["cpu", "full"]))
        self.assertIn("exactly the same words as the processor", shown["message"])
        # One model at a time, and every sample is read.
        self.assertEqual(self.log, [("load", "cpu", "cpu"), ("close", "cpu", 16050), ("load", "full", "vulkan"), ("close", "full", 16050)])

    def test_the_careful_way_is_read_only_when_it_is_needed(self):
        level, shown = self.compare({"cpu": RIGHT, "full": WRONG, "careful": RIGHT.replace("fox", "box")})
        self.assertEqual(level, "careful")
        self.assertEqual([row["wrong"] for row in shown["rows"]][2], 1)
        self.assertGreater(shown["rows"][1]["wrong"], 5)
        self.assertIn("all but one word the same as the processor", shown["message"])
        self.assertIn("careful way", shown["message"])

    def test_wrong_words_crashes_and_a_silent_step_to_the_processor_all_count(self):
        for reply in (WRONG, RuntimeError("driver"), None):
            with self.subTest(reply):
                level, shown = self.compare({"cpu": RIGHT, "full": reply, "careful": reply})
                self.assertEqual(level, "cpu")
                self.assertIn("processor writes your text", shown["message"])
                self.assertIn("gets words wrong" if reply is WRONG else "cannot run", shown["message"])
                if reply is not WRONG: self.assertTrue(shown["rows"][1]["problem"])

    def test_nothing_is_judged_without_the_processor(self):
        with self.assertRaisesRegex(RuntimeError, "no memory"):
            self.compare({"cpu": RuntimeError("no memory")})
        self.assertEqual(self.log[-1][0], "close")

    def test_it_can_be_stopped(self):
        with self.assertRaises(InterruptedError):
            self.compare({"cpu": RIGHT}, cancelled=lambda: bool(self.log))
        self.assertEqual(self.log[-1][:2], ("close", "cpu"))

    def test_long_recordings_are_cut_to_what_is_worth_waiting_for(self):
        with patch("voiceprompt.audio.AudioProcessor", return_value=Mock(process=lambda audio, final=False: audio)):
            self.assertEqual(len(compare.sound([(np.zeros(16000, np.float32), 16000)] * 50)), 30 * 16000)
            self.assertEqual(len(compare.sound([(np.zeros(16000, np.float32), 16000)] * 2)), 32000)


class AppTests(unittest.TestCase):
    def app(self, **settings):
        app = object.__new__(VoicePromptApp)
        app.settings = Settings(**{"backend": "nemotron", "selected_model_id": "nemotron", **settings})
        app.__dict__.update(_working=False, _quitting=False, _updating=False, _recent_audio=None, _preparation_cancelled=False,
                            last_error="", detail="", comparison=None, _ready=True, transcriber=Mock(), _asset_identity="kept",
                            models=Mock(runtime_settings=lambda settings, verify: settings))
        import threading
        app._control = threading.RLock()
        app._begin_work = Mock(return_value=7); app.set_status = Mock(); app._prepare = Mock(); app._record_error = Mock()
        app._complete_work = Mock()
        app._submit_work = lambda sid, worker, *arguments: worker(*arguments)
        return app

    def test_it_frees_the_model_compares_and_makes_ready_again(self):
        app, trust = self.app(), Mock()
        before = app.transcriber
        replies = {"cpu": RIGHT, "full": WRONG, "careful": WRONG}
        with patch("voiceprompt.main.create_transcriber", side_effect=lambda settings: Reader(settings, replies, [])), \
             patch.object(compare, "sample", return_value=np.zeros(1600, np.float32)), patch.object(graphics, "trust", return_value=trust):
            app.compare_devices()
        before.close.assert_called_once()
        trust.remember.assert_called_once_with(graphics.engine("nemotron"), "cpu")
        self.assertEqual((app.comparison.state, app.comparison.source), ("done", "sample"))
        app._prepare.assert_called_once(); app._complete_work.assert_called_once_with(7)
        app.dismiss_comparison()
        self.assertIsNone(app.comparison)

    def test_a_failure_is_shown_and_dictation_still_comes_back(self):
        app = self.app()
        app.models.runtime_settings = Mock(side_effect=RuntimeError("Download the model first."))
        app.compare_devices()
        self.assertEqual(app.comparison.state, "failed")
        self.assertIn("Download the model first.", app.comparison.message)
        app._prepare.assert_called_once(); app._complete_work.assert_called_once_with(7)

    def test_stopping_it_leaves_nothing_behind(self):
        app = self.app()
        with patch.object(compare, "sample", return_value=np.zeros(10, np.float32)), patch.object(compare, "run", side_effect=InterruptedError):
            app._submit_work = lambda sid, worker, *arguments: (setattr(app, "_preparation_cancelled", True), worker(*arguments))
            app.compare_devices()
        self.assertFalse(app._preparation_cancelled)
        self.assertIsNone(app.comparison)
        app._prepare.assert_called_once()

    def test_it_is_refused_where_it_makes_no_sense(self):
        for change in ({"backend": "parakeet"}, {"speech_source": "cloud"}, {"selected_model_id": "none"}):
            with self.subTest(change), self.assertRaises(ValueError): self.app(**change).compare_devices()
        app = self.app(); app._working = True
        with self.assertRaises(ValueError): app.compare_devices()


if __name__ == "__main__":
    unittest.main()
