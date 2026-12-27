"""Small models through transcribe.cpp, on Vulkan or the CPU.

Cohere Transcribe 2 Nano is the accurate one and Parakeet 110M the lightest. Both
read finished stretches of audio rather than a live stream, so long recordings are
decoded in pieces while the user is still speaking. Releasing the key then leaves
only the last piece to recognize.
"""
from __future__ import annotations

import re
import wave
from pathlib import Path

import numpy as np

from voiceprompt import graphics
from voiceprompt.resources import release_loading_memory


MODEL_FILENAME = "cohere-transcribe-2.0-nano-Q4_K_M.gguf"
SAMPLE_RATE = 16000
PIECE_SECONDS = 24          # Longest audio decoded at once; the model accepts 35 s.
EARLIEST_CUT_SECONDS = 14   # Never leave the model a needlessly short piece.
QUIET_WINDOW = SAMPLE_RATE // 5
PAUSE_AFTER_SECONDS = 9     # From here on, recognize a piece as soon as the speaker pauses.
PAUSE_FRAMES = 20           # 400 ms, in 20 ms frames.
PAUSE_LEVEL = 0.1           # Relative to the loud parts of the same piece.
MINIMUM_SAMPLES = SAMPLE_RATE  # Very short clips are padded; the model invents words for them.
SILENCE_LEVEL = 0.0015
WARMUP_WORDS = {"gardening", "pleasant", "place", "think", "people"}


def _warmup_audio() -> np.ndarray:
    path = Path(__file__).parent / "assets/nemotron-warmup.wav"
    try:
        with wave.open(str(path), "rb") as source:
            if (source.getframerate(), source.getnchannels(), source.getsampwidth()) != (SAMPLE_RATE, 1, 2):
                raise ValueError
            return np.frombuffer(source.readframes(source.getnframes()), dtype="<i2").astype(np.float32) / 32768
    except (OSError, ValueError, EOFError, wave.Error) as exc:
        raise RuntimeError("The bundled speech warmup is missing or damaged. Reinstall VoicePrompt.") from exc


def quiet_cut(audio: np.ndarray) -> int:
    """The middle of the quietest 200 ms late in a full piece."""
    step = SAMPLE_RATE // 50
    start = EARLIEST_CUT_SECONDS * SAMPLE_RATE
    energy = np.concatenate(([0.0], np.cumsum(np.square(audio[start:], dtype=np.float64))))
    offsets = np.arange(0, len(energy) - QUIET_WINDOW, step)
    quietest = offsets[int(np.argmin(energy[offsets + QUIET_WINDOW] - energy[offsets]))]
    return int(start + quietest + QUIET_WINDOW // 2)


def _levels(audio: np.ndarray) -> np.ndarray:
    """Loudness of each 20 ms, aligned to the end of the audio."""
    frame = SAMPLE_RATE // 50
    aligned = audio[len(audio) % frame:]
    return np.sqrt(np.mean(np.square(aligned.reshape(-1, frame), dtype=np.float64), axis=1))


def is_silent(audio: np.ndarray) -> bool:
    levels = _levels(audio)
    return not len(levels) or bool(levels.max() < SILENCE_LEVEL)


def pause_cut(audio: np.ndarray) -> int:
    """The middle of a pause at the end of the audio, or 0 while speech goes on."""
    levels = _levels(audio)
    if levels[-PAUSE_FRAMES:].max() >= PAUSE_LEVEL * np.percentile(levels, 90):
        return 0
    return len(audio) - PAUSE_FRAMES * (SAMPLE_RATE // 50) // 2


class CohereTranscriber:
    backend_name = "cohere"
    title = "Cohere Transcribe 2 Nano"
    filename = MODEL_FILENAME
    identity = "cohere-transcribe-2.0-nano-q4"
    options = {"language": "en", "transcript_style": "clean"}
    streaming = True  # Completed pieces are recognized during speech.

    def __init__(self, device: str = "vulkan", cpu_threads: int = 4, model_directory: str = "") -> None:
        if device not in {"vulkan", "cpu"}:
            raise ValueError(f"{self.title} processing must be vulkan or cpu.")
        self.device = device
        self.cpu_threads = cpu_threads
        self.model_directory = model_directory
        self.loaded_model = ""
        self.fallback_reason = ""
        self._model = None
        self._session = None
        self._pending = np.empty(0, dtype=np.float32)
        self._texts: list[str] = []
        self._active = False

    def preload(self) -> None:
        if self._session is not None:
            return
        if not self.model_directory:
            raise RuntimeError(f"Download {self.title} in Settings, Models, then prepare it.")
        speech = _warmup_audio()
        if self.device == "vulkan":
            try:
                self._load("vulkan", speech)
                return
            except graphics.GraphicsMistakes:
                raise  # The app tries a more careful way first.
            except Exception as exc:
                # No Vulkan device, not enough graphics memory, or a driver that
                # returns wrong text. The CPU gives the same transcript.
                self._unload()
                self.fallback_reason = f"Graphics processing was unavailable ({type(exc).__name__}); using the CPU"
        self._load("cpu", speech)

    def _load(self, device: str, speech: np.ndarray) -> None:
        import transcribe_cpp

        try:
            self._model = transcribe_cpp.Model(Path(self.model_directory) / self.filename, backend=device)
            self._session = self._model.session(n_threads=self.cpu_threads)
            release_loading_memory()
            # Real speech compiles the graphics kernels before the first
            # dictation and proves that this driver computes correct results.
            said = self._decode(speech)
            if device == "vulkan":
                graphics.check(self.backend_name, said)
            heard = set(re.findall(r"[a-z]+", said.casefold()))
            if len(WARMUP_WORDS & heard) < 3:
                raise RuntimeError(f"Speech recognition on {device} returned an incorrect warmup result.")
        except Exception:
            self._unload()
            raise
        self.loaded_model = f"{self.identity}-{device}"

    def _decode(self, audio: np.ndarray) -> str:
        import transcribe_cpp

        if is_silent(audio):
            return ""
        audio = np.ascontiguousarray(audio, dtype=np.float32)
        if not np.isfinite(audio).all():
            raise RuntimeError(f"{self.title} received invalid microphone samples. Nothing was pasted.")
        if len(audio) < MINIMUM_SAMPLES:
            audio = np.pad(audio, (0, MINIMUM_SAMPLES - len(audio)))
        try:
            result = self._session.run(audio, timestamps="none", **self.options)
        except transcribe_cpp.OutputRepetition as exc:
            # The engine already removed the repeated words from this result.
            if exc.partial_result is None:
                raise
            result = exc.partial_result
        return result.text.strip()

    def begin_session(self, hotwords: str | None = None) -> None:
        # Dictionary replacements still run on the final text in the app.
        self.preload()
        self.abort_session()
        self._active = True

    def accept_audio(self, audio: np.ndarray) -> None:
        if not self._active:
            raise RuntimeError("No active speech session.")
        audio = np.asarray(audio, dtype=np.float32).reshape(-1)
        if not len(audio):
            return
        self._pending = np.concatenate((self._pending, audio))
        maximum = PIECE_SECONDS * SAMPLE_RATE
        while len(self._pending) >= maximum:
            self._take(quiet_cut(self._pending[:maximum]))
        if len(self._pending) >= PAUSE_AFTER_SECONDS * SAMPLE_RATE:
            cut = pause_cut(self._pending)
            if cut:
                self._take(cut)

    def _take(self, cut: int) -> None:
        piece, self._pending = self._pending[:cut], self._pending[cut:].copy()
        self._append(piece)

    def _append(self, audio: np.ndarray) -> None:
        import transcribe_cpp

        try:
            text = self._decode(audio)
        except transcribe_cpp.OutputTruncated:
            raise  # Never paste an incomplete transcript.
        except transcribe_cpp.TranscribeError as exc:
            if not self.loaded_model.endswith("-vulkan"):
                raise
            # The graphics device was lost or ran out of memory mid-recording.
            self._unload()
            self.fallback_reason = f"Graphics processing failed ({type(exc).__name__}); using the CPU"
            self._load("cpu", _warmup_audio())
            text = self._decode(audio)
        if text:
            self._texts.append(text)

    def finish_session(self) -> str:
        if not self._active:
            return ""
        try:
            if len(self._pending):
                self._append(self._pending)
            return re.sub(r"\s+", " ", " ".join(self._texts)).strip()
        finally:
            self.abort_session()

    def abort_session(self) -> None:
        self._active = False
        self._texts = []
        self._pending = np.empty(0, dtype=np.float32)

    def _unload(self) -> None:
        session, self._session = self._session, None
        model, self._model = self._model, None
        for resource in (session, model):
            if resource is not None:
                resource.close()
        self.loaded_model = ""

    def close(self) -> None:
        self.abort_session()
        self._unload()


class CompactTranscriber(CohereTranscriber):
    """NVIDIA's 110-million-parameter Parakeet, for computers with little memory."""

    backend_name = "compact"
    title = "Parakeet 110M"
    filename = "parakeet-tdt_ctc-110m-Q8_0.gguf"
    identity = "parakeet-tdt_ctc-110m-q8"
    options = {}
