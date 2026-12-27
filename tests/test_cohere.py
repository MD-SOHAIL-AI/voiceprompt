import types
import unittest
from pathlib import Path
from unittest.mock import patch

import numpy as np

from voiceprompt.cohere import (
    EARLIEST_CUT_SECONDS, MINIMUM_SAMPLES, MODEL_FILENAME, PIECE_SECONDS, SAMPLE_RATE, CohereTranscriber,
    CompactTranscriber, quiet_cut,
)
from voiceprompt.config import Settings
from voiceprompt.graphics import KNOWN, GraphicsMistakes
from voiceprompt.transcriber import create_transcriber

WARMUP = KNOWN["cohere"]


class TranscribeError(RuntimeError):
    partial_result = None


class OutputTruncated(TranscribeError):
    pass


class OutputRepetition(OutputTruncated):
    pass


class Engine(types.ModuleType):
    """The parts of transcribe_cpp used by the adapter, without native code."""
    TranscribeError, OutputTruncated, OutputRepetition = TranscribeError, OutputTruncated, OutputRepetition

    def __init__(self, *, vulkan="works"):
        super().__init__("transcribe_cpp")
        self.vulkan, self.loads, self.closed, self.audio, self.replies = vulkan, [], [], [], []
        engine = self

        class Session:
            def __init__(self, device): self.device = device
            def close(self): engine.closed.append("session")
            def run(self, audio, **options):
                engine.options = options
                engine.audio.append((self.device, np.array(audio)))
                if len([a for a in engine.audio if a[0] == self.device]) == 1:
                    return types.SimpleNamespace(text="zzz" if self.device == "vulkan" and engine.vulkan == "garbled" else WARMUP)
                reply = engine.replies.pop(0) if engine.replies else f"piece{len(engine.audio)}"
                if isinstance(reply, Exception): raise reply
                return types.SimpleNamespace(text=reply)

        class Model:
            def __init__(self, path, backend):
                engine.loads.append((Path(path).name, backend))
                if backend == "vulkan" and engine.vulkan == "missing": raise TranscribeError("no device")
                self.device = backend
            def session(self, n_threads): engine.threads = n_threads; return Session(self.device)
            def close(self): engine.closed.append("model")
        self.Model = Model


def speech(seconds, level=.1):
    return np.random.default_rng(1).normal(0, level, round(seconds * SAMPLE_RATE)).astype(np.float32)


class CohereTests(unittest.TestCase):
    def backend(self, engine, **options):
        patcher = patch.dict("sys.modules", transcribe_cpp=engine)
        patcher.start()
        self.addCleanup(patcher.stop)
        return CohereTranscriber(model_directory="weights", **options)

    def test_factory_selects_cohere_without_loading_the_engine(self):
        with patch.dict("sys.modules", transcribe_cpp=None):
            backend = create_transcriber(Settings(backend="cohere", nemotron_device="cpu", cpu_threads=2))
        self.assertIsInstance(backend, CohereTranscriber)
        self.assertEqual((backend.device, backend.cpu_threads), ("cpu", 2))

    def test_the_compact_model_uses_the_same_engine_with_its_own_file_and_options(self):
        engine = Engine(); self.backend(engine)
        backend = create_transcriber(Settings(backend="compact", nemotron_device="cpu"))
        self.assertIsInstance(backend, CompactTranscriber)
        backend.model_directory = "weights"
        backend.preload()
        self.assertEqual(engine.loads, [("parakeet-tdt_ctc-110m-Q8_0.gguf", "cpu")])
        self.assertTrue(backend.loaded_model.endswith("-cpu"))
        self.assertEqual(set(engine.options), {"timestamps"})

    def test_vulkan_is_warmed_with_speech_and_used(self):
        engine = Engine(); backend = self.backend(engine)
        backend.preload(); backend.preload()
        self.assertEqual(engine.loads, [(MODEL_FILENAME, "vulkan")])
        self.assertEqual(backend.loaded_model, "cohere-transcribe-2.0-nano-q4-vulkan")
        self.assertEqual(backend.fallback_reason, "")
        backend.begin_session()
        self.assertEqual(backend.finish_session(), "")  # Warmup text never reaches a recording.

    def test_missing_graphics_falls_back_to_cpu(self):
        engine = Engine(vulkan="missing"); backend = self.backend(engine)
        backend.preload()
        self.assertEqual([device for _, device in engine.loads], ["vulkan", "cpu"])
        self.assertTrue(backend.loaded_model.endswith("-cpu"))
        self.assertIn("using the CPU", backend.fallback_reason)

    def test_wrong_words_from_the_graphics_are_left_to_the_app(self):
        engine = Engine(vulkan="garbled"); backend = self.backend(engine)
        with self.assertRaises(GraphicsMistakes): backend.preload()
        self.assertEqual([device for _, device in engine.loads], ["vulkan"])
        self.assertEqual((engine.closed, backend.loaded_model), (["session", "model"], ""))

    def test_graphics_failure_mid_recording_keeps_every_word(self):
        engine = Engine(); backend = self.backend(engine)
        backend.begin_session()
        engine.replies = [TranscribeError("device lost"), "all the words"]
        audio = speech(3)
        backend.accept_audio(audio)
        self.assertEqual(backend.finish_session(), "all the words")
        self.assertTrue(backend.loaded_model.endswith("-cpu"))
        np.testing.assert_array_equal(engine.audio[-1][1], audio)

    def test_cpu_failure_is_reported_instead_of_retried_forever(self):
        engine = Engine(); backend = self.backend(engine, device="cpu")
        backend.begin_session(); backend.accept_audio(speech(2))
        engine.replies = [TranscribeError("broken")]
        with self.assertRaises(TranscribeError): backend.finish_session()
        self.assertEqual(len(engine.loads), 1)

    def test_long_recording_is_decoded_in_pieces_without_losing_or_repeating_samples(self):
        engine = Engine(); backend = self.backend(engine)
        audio = speech(61.3)
        audio[18 * SAMPLE_RATE:round(18.4 * SAMPLE_RATE)] = 0
        backend.begin_session()
        for offset in range(0, len(audio), 1600): backend.accept_audio(audio[offset:offset + 1600])
        during = len(engine.audio)
        text = backend.finish_session()
        pieces = [piece for _, piece in engine.audio[1:]]
        np.testing.assert_array_equal(np.concatenate(pieces), audio)
        self.assertGreaterEqual(during, 3)  # Warmup and at least two pieces before release.
        self.assertAlmostEqual(len(pieces[0]) / SAMPLE_RATE, 18.2, delta=.12)
        self.assertTrue(all(len(piece) <= PIECE_SECONDS * SAMPLE_RATE for piece in pieces))
        self.assertEqual(text.split(), [f"piece{n + 2}" for n in range(len(pieces))])

    def test_a_pause_is_used_to_finish_early_without_losing_samples(self):
        engine = Engine(); backend = self.backend(engine)
        audio = speech(13)
        audio[4 * SAMPLE_RATE:5 * SAMPLE_RATE] = 0  # Too early to be worth a piece.
        audio[10 * SAMPLE_RATE:11 * SAMPLE_RATE] = 0
        backend.begin_session()
        for offset in range(0, len(audio), 1600): backend.accept_audio(audio[offset:offset + 1600])
        self.assertEqual(len(engine.audio), 2)
        self.assertAlmostEqual(len(engine.audio[1][1]) / SAMPLE_RATE, 10.2, delta=.11)
        backend.finish_session()
        np.testing.assert_array_equal(np.concatenate([piece for _, piece in engine.audio[1:]]), audio)

    def test_cut_is_never_before_the_earliest_point(self):
        audio = speech(PIECE_SECONDS); audio[:SAMPLE_RATE * 5] = 0
        self.assertGreaterEqual(quiet_cut(audio), EARLIEST_CUT_SECONDS * SAMPLE_RATE)
        self.assertLessEqual(quiet_cut(np.zeros(PIECE_SECONDS * SAMPLE_RATE, np.float32)), PIECE_SECONDS * SAMPLE_RATE)

    def test_silence_and_short_clips_do_not_invent_words(self):
        engine = Engine(); backend = self.backend(engine)
        backend.begin_session(); backend.accept_audio(np.zeros(32000, np.float32))
        self.assertEqual(backend.finish_session(), "")
        self.assertEqual(len(engine.audio), 1)
        backend.begin_session(); backend.accept_audio(speech(.3))
        backend.finish_session()
        self.assertEqual(len(engine.audio[-1][1]), MINIMUM_SAMPLES)
        self.assertEqual(engine.options["language"], "en")

    def test_incomplete_text_is_refused_but_removed_repetition_is_kept(self):
        engine = Engine(); backend = self.backend(engine)
        repeated = OutputRepetition("loop"); repeated.partial_result = types.SimpleNamespace(text="kept once")
        backend.begin_session(); backend.accept_audio(speech(2)); engine.replies = [repeated]
        self.assertEqual(backend.finish_session(), "kept once")
        backend.begin_session(); backend.accept_audio(speech(2)); engine.replies = [OutputTruncated("budget")]
        with self.assertRaises(OutputTruncated): backend.finish_session()
        self.assertEqual(len(engine.loads), 1)

    def test_abort_and_close_leave_nothing_for_the_next_recording(self):
        engine = Engine(); backend = self.backend(engine)
        backend.begin_session(); backend.accept_audio(speech(3)); backend.abort_session()
        with self.assertRaises(RuntimeError): backend.accept_audio(speech(1))
        backend.begin_session()
        self.assertEqual(backend.finish_session(), "")
        backend.close(); backend.close()
        self.assertEqual(engine.closed, ["session", "model"])
        self.assertEqual(backend.loaded_model, "")

    def test_missing_model_asks_for_a_download_before_loading_anything(self):
        engine = Engine(); self.backend(engine)
        with self.assertRaisesRegex(RuntimeError, "Download"): CohereTranscriber().preload()
        self.assertEqual(engine.loads, [])


if __name__ == "__main__":
    unittest.main()
