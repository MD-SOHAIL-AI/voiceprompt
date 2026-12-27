"""A persistent, killable ASR worker. No model libraries are imported by the UI."""
from __future__ import annotations

import copy
import multiprocessing as mp
import os
import subprocess
import sys
import threading
import time
from pathlib import Path

import numpy as np

from voiceprompt import graphics

ON_GRAPHICS = frozenset({"nemotron", "cohere", "compact"})


def run_worker(handle: int):
    from multiprocessing.connection import PipeConnection
    connection = PipeConnection(handle)
    backend = None
    try:
        settings = connection.recv()
        graphics.checking = getattr(settings, "graphics_check", True)
        from voiceprompt.downloads import install_hub_progress, set_reporter
        progress_lock = threading.Lock()
        def report(value):
            with progress_lock:
                connection.send(("progress", value))
        set_reporter(report)
        if not getattr(settings, 'model_directory', ''):
            install_hub_progress(report)  # A model chosen before the model library existed.
        if settings.backend == "nemotron":
            from voiceprompt.nemotron import NemotronTranscriber
            directory = getattr(settings, 'model_directory', '')
            backend = NemotronTranscriber(settings.nemotron_device,
                str(Path(directory) / 'nemotron-speech-streaming-en-0.6b.q8_0.gguf') if directory else '')
        else:
            from voiceprompt.transcriber import create_transcriber
            backend = create_transcriber(settings)
        from voiceprompt.resources import Manners
        manners = Manners()
        while True:
            command, argument = connection.recv()
            manners.before(command)
            started = time.monotonic()
            try:
                if command == "close":
                    backend.close()
                    connection.send(("ok", None, "", ""))
                    return
                if command == "describe":
                    import importlib
                    if backend.backend_name == "parakeet":
                        importlib.import_module("sherpa_onnx")
                    elif backend.backend_name == "moonshine":
                        importlib.import_module("moonshine_voice.transcriber")
                    elif backend.backend_name == "whisper":
                        importlib.import_module("faster_whisper")
                    elif backend.backend_name in {"cohere", "compact"}:
                        importlib.import_module("transcribe_cpp").backends()
                    value = {"backend": backend.backend_name, "streaming": backend.streaming}
                elif command == "options":
                    backend.update_options(*argument)
                    value = None
                elif command == "transcribe_batch" and backend.backend_name == "whisper":
                    value = backend.transcribe(argument)
                else:
                    method = getattr(backend, command)
                    value = method() if argument is None else method(argument)
                    if command == "accept_audio":
                        value = getattr(backend, "partial_text", "")
                manners.after(command, time.monotonic() - started, argument)
                connection.send(("ok", value, backend.loaded_model, backend.fallback_reason))
            except Exception as exc:
                # Exceptions can contain private paths; report only type and a safe action.
                connection.send(("error", type(exc).__name__))
    except (EOFError, BrokenPipeError, OSError):
        pass
    finally:
        if backend is not None:
            backend.close()
        connection.close()


class ManagedTranscriber:
    def __init__(self, settings):
        self.settings = copy.deepcopy(settings)
        self.backend_name = settings.backend
        self.streaming = settings.backend != "whisper" or settings.whisper_phrase_decoding
        self.loaded_model = ""
        self.fallback_reason = ""
        self.progress = None
        self._process = self._connection = None
        self._lock = threading.RLock()
        self._pending = np.empty(0, dtype=np.float32)
        self.partial_text = ""  # Words heard so far. For the screen only, never pasted.
        self._active = False
        self._deadline = None
        self._lifecycle = threading.RLock()
        self._prepared = False  # The model has loaded here before, so it can be reloaded on demand.
        self._closed = False
        self._graphics_failure = ""
        self._level = "full"  # How carefully the graphics chip is used.
        # A comparison wants to see what the chip really writes.
        self._checks = getattr(settings, "graphics_check", True)
        if self._uses_graphics() and self._checks:
            self._use(graphics.trust().level(graphics.engine(settings.backend)))
        elif self._uses_graphics():
            self._level = getattr(settings, "graphics_level", "full")

    def _uses_graphics(self):
        return self.settings.backend in ON_GRAPHICS and self.settings.nemotron_device == "vulkan"

    def _use(self, level):
        self._level = level
        if level == "cpu":
            self.settings.nemotron_device = "cpu"
            self._graphics_failure = "Your graphics chip isn't reliable with this model, so the processor writes your text"

    def _distrust(self):
        """The chip wrote wrong words. Try the next way, and remember it."""
        level = graphics.LEVELS[graphics.LEVELS.index(self._level) + 1]
        graphics.trust().remember(graphics.engine(self.settings.backend), level)
        self._use(level)

    @property
    def prepared(self):
        return self._prepared

    @property
    def asleep(self):
        """A prepared model whose memory was released; the next recording reloads it."""
        return self._prepared and not self.loaded_model

    def _start(self):
        with self._lifecycle:
            self._start_locked()

    def _start_locked(self):
        self._deadline = None
        self._closed = False
        if self._process is not None and self._process.poll() is None:
            return
        self.interrupt()
        parent, child = mp.Pipe()
        try:
            os.set_handle_inheritable(child.fileno(), True)
            startup = subprocess.STARTUPINFO()
            startup.lpAttributeList = {"handle_list": [child.fileno()]}
            if getattr(sys, "frozen", False):
                command = [sys.executable, "--speech-worker", str(child.fileno())]
            else:
                # Windows' venv exe is a redirector that starts another process.
                # Monitor/kill the interpreter that actually owns native allocations.
                bootstrap = (f"import sys; sys.path = {sys.path!r}; "
                             f"from voiceprompt.backend_process import run_worker; run_worker({child.fileno()!r})")
                command = [getattr(sys, "_base_executable", sys.executable), "-c", bootstrap]
            self._process = subprocess.Popen(
                command, startupinfo=startup, close_fds=True,
                env={**os.environ, **graphics.CAREFUL} if self._level == "careful" else None,
                creationflags=subprocess.CREATE_NO_WINDOW,
                stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                cwd=None if getattr(sys, "frozen", False) else Path(__file__).resolve().parent.parent,
            )
            self._connection = parent
            parent.send(self.settings)
        except Exception:
            parent.close()
            self.interrupt()
            raise
        finally:
            os.set_handle_inheritable(child.fileno(), False)
            child.close()

    def _exchange(self, command, argument=None, timeout=30):
        with self._lock:
            connection = self._connection
            if connection is None:
                raise RuntimeError("The speech worker is unavailable. Prepare the model again.")
            try:
                connection.send((command, argument))
                deadline = time.monotonic() + timeout
                if self._deadline is not None and command not in {"preload", "abort_session", "options"}:
                    deadline = min(deadline, self._deadline)
                while time.monotonic() < deadline:
                    if not connection.poll(min(0.05, max(0, deadline - time.monotonic()))):
                        continue
                    reply = connection.recv()
                    if connection is not self._connection:
                        raise RuntimeError("This speech operation was cancelled.")
                    if reply[0] == "progress":
                        if self.progress:
                            self.progress(reply[1])
                        continue
                    if reply == ("error", "GraphicsMistakes") and self._uses_graphics() and self._checks:
                        self._distrust()
                    if reply[0] == "error":
                        raise RuntimeError(f"Speech engine failed ({reply[1]}). Prepare the model or retry the recording.")
                    _, value, model, fallback = reply
                    if connection is not self._connection:
                        raise RuntimeError("This speech operation was cancelled.")
                    self.loaded_model, self.fallback_reason = model, fallback or self._graphics_failure
                    return value
                raise RuntimeError("The speech worker stopped responding. Prepare the model again.")
            except (EOFError, BrokenPipeError, OSError) as exc:
                if connection is self._connection and self._uses_graphics() and self._checks:
                    # Nobody cancelled, so the graphics driver took the worker
                    # down. Use the CPU until the model or its device is changed.
                    self.settings.nemotron_device = "cpu"
                    self._graphics_failure = "Graphics processing stopped unexpectedly; using the CPU"
                self._interrupt_connection(connection)
                raise RuntimeError("The speech worker stopped. Free some memory, then prepare the model or retry.") from exc
            except Exception:
                self._interrupt_connection(connection)
                raise

    def _interrupt_connection(self, connection):
        with self._lifecycle:
            if connection is self._connection:
                self.interrupt()

    def cancellation(self):
        with self._lifecycle:
            connection = self._connection
        return lambda: self._interrupt_connection(connection) if connection is not None else None

    def set_finalization_deadline(self, deadline):
        self._deadline = deadline

    def preload(self):
        self._load(1800)
        self._prepared = True

    def _load(self, timeout, *, waking=False):
        while True:
            way = (self._level, self.settings.nemotron_device)
            with self._lifecycle:
                if waking and self._closed:
                    return
                self._start_locked()
            try:
                return self._exchange("preload", timeout=timeout)
            except RuntimeError:
                # The graphics crashed or wrote wrong words: load once more in
                # the next way. The processor is the last one.
                if way == (self._level, self.settings.nemotron_device):
                    raise

    def sleep(self):
        """Detach an idle worker at once; the returned call ends it and frees its memory."""
        with self._lifecycle:
            if not self._prepared or self._process is None or self._active:
                return None
            process, connection = self._process, self._connection
            self._process = self._connection = None
            self.loaded_model = ""
        return lambda: self._terminate(process, connection)

    def wake(self):
        """Reload a sleeping model. Safe to call from a background thread."""
        with self._lock:
            with self._lifecycle:
                if self._closed or not self._prepared:
                    return
                if self.loaded_model and self._process is not None and self._process.poll() is None:
                    return
            self._load(180, waking=True)

    def begin_session(self, hotwords=None):
        self._deadline = None
        self._pending = np.empty(0, dtype=np.float32)
        self.partial_text = ""
        self._active = False
        with self._lock:
            self.wake()
            self._exchange("begin_session", hotwords)
        self._active = True

    def accept_audio(self, audio):
        if not self._active:
            raise RuntimeError("No active transcription session.")
        if len(audio):
            # WASAPI delivers roughly 10 ms blocks. One synchronous pipe round
            # trip per block competes with capture; send 100 ms at a time.
            self._pending = np.concatenate((self._pending, np.asarray(audio, dtype=np.float32).reshape(-1)))
            while len(self._pending) >= 1600:
                chunk, self._pending = self._pending[:1600], self._pending[1600:]
                self.partial_text = self._exchange("accept_audio", chunk, timeout=30) or ""

    def finish_session(self):
        if not self._active:
            return ""
        try:
            if len(self._pending):
                self._exchange("accept_audio", self._pending)
            return self._exchange("finish_session")
        finally:
            self._active = False
            self._pending = np.empty(0, dtype=np.float32)

    def transcribe_batch(self, audio):
        """Offline comparison using the same loaded Whisper weights and options."""
        self._deadline = None
        return self._exchange("transcribe_batch", audio)

    def abort_session(self):
        self._active = False
        self._pending = np.empty(0, dtype=np.float32)
        if self._connection is not None:
            self._exchange("abort_session", timeout=2)

    def update_options(self, language, beam_size, vad_filter):
        self.settings.language, self.settings.beam_size, self.settings.vad_filter = language, beam_size, vad_filter
        if self._connection is not None:
            self._exchange("options", (language, beam_size, vad_filter))

    def interrupt(self):
        with self._lifecycle:
            self._interrupt_locked()

    def _interrupt_locked(self):
        # Deliberately does not acquire the RPC lock: cancellation must unblock recv.
        process, connection = self._process, self._connection
        self._process = self._connection = None
        self._active = False
        self._pending = np.empty(0, dtype=np.float32)
        self.loaded_model = ""
        self._terminate(process, connection)

    @staticmethod
    def _terminate(process, connection):
        if process is not None and process.poll() is None:
            process.terminate()
            try:
                process.wait(timeout=2)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait(timeout=2)
        if connection is not None:
            connection.close()

    def close(self):
        with self._lifecycle:
            self._closed = True
            self._prepared = False
            self.interrupt()


def create_managed_transcriber(settings):
    return ManagedTranscriber(settings)
