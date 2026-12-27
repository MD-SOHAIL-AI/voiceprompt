"""Download pinned models and dictate through the real speech worker.

Runs on Windows without a microphone. With --engine it exercises the packaged
engine, including its bundled native libraries, instead of this source tree.
"""
from __future__ import annotations

import argparse
import json
import re
import shutil
import sys
import tempfile
import time
import wave
from dataclasses import replace
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from voiceprompt.backend_process import ManagedTranscriber  # noqa: E402
from voiceprompt.config import Settings  # noqa: E402
from voiceprompt.model_library import ModelLibrary  # noqa: E402
from voiceprompt.resources import memory_metrics  # noqa: E402

# What the clip says, as a sanity threshold only. It was transcribed by a model and
# checked by no one, so it cannot rank models against each other.
REFERENCE = ("because i love everything while doing gardening it is a pleasant place where i sit and think about the "
             "people and whatever it may be so it is a pleasant place where i sit and i usually used to talk with "
             "mother family or whatever it may be").split()


def word_errors(expected, actual):
    row = list(range(len(actual) + 1))
    for i, left in enumerate(expected, 1):
        previous, row[0] = row[0], i
        for j, right in enumerate(actual, 1):
            previous, row[j] = row[j], min(row[j] + 1, row[j - 1] + 1, previous + (left != right))
    return row[-1]


def clip():
    with wave.open(str(ROOT / "voiceprompt/assets/nemotron-warmup.wav"), "rb") as source:
        return np.frombuffer(source.readframes(source.getnframes()), dtype="<i2").astype(np.float32) / 32768


def dictate(worker, audio):
    worker.begin_session("")
    started = time.perf_counter()
    for offset in range(0, len(audio), 1600):
        worker.accept_audio(audio[offset:offset + 1600])
    during = time.perf_counter() - started
    dictate.live = worker.partial_text  # What the screen shows just before the end.
    started = time.perf_counter()
    text = worker.finish_session()
    return text, during, time.perf_counter() - started


def check(library, model_id, device, engine):
    model = library.model(model_id)
    settings = replace(Settings(), selected_model_id=model_id, backend=model["engine"], nemotron_device=device)
    if model["engine"] == "whisper": settings.model = model["variant"]
    if model["engine"] == "moonshine": settings.streaming_model = model["variant"]
    worker = ManagedTranscriber(library.runtime_settings(settings, verify=True))
    result = {"model": model_id, "device": device, "packaged": bool(engine)}
    try:
        started = time.perf_counter()
        worker.preload()
        result.update(load_seconds=round(time.perf_counter() - started, 2), loaded=worker.loaded_model,
                      fallback=worker.fallback_reason)
        speech, pause = clip(), np.zeros(8000, dtype=np.float32)
        for name, audio, repeats in (("short", speech, 1), ("long", np.concatenate((speech, pause, speech, pause, speech)), 3)):
            text, during, finish = dictate(worker, audio)
            errors = word_errors(REFERENCE * repeats, re.findall(r"[a-z']+", text.casefold()))
            result[name] = {"audio_seconds": round(len(audio) / 16000, 1), "decode_during_speech_seconds": round(during, 2),
                            "finish_seconds": round(finish, 2), "word_errors": errors, "words": len(REFERENCE) * repeats, "text": text,
                            "live_text": dictate.live}
            if errors > .25 * len(REFERENCE) * repeats:
                raise SystemExit(f"{model_id} made too many errors on public speech: {json.dumps(result, indent=2)}")
            if name == "long" and model["engine"] in {"nemotron", "parakeet"} and not dictate.live.strip():
                raise SystemExit(f"{model_id} showed no words while listening.")
        result["memory"] = memory_metrics(worker._process.pid)
        process = worker._process
        finish = worker.sleep()
        finish()
        if not worker.asleep or process.poll() is None:
            raise SystemExit(f"{model_id} did not release its worker.")
        started = time.perf_counter()
        worker.begin_session("")
        result["wake_seconds"] = round(time.perf_counter() - started, 2)
        worker.abort_session()
        text, _, _ = dictate(worker, speech)
        if text != result["short"]["text"]:
            raise SystemExit(f"{model_id} changed its transcript after reloading.")
        worker.begin_session("")
        worker.accept_audio(speech[:16000])
        worker.cancellation()()  # What the app's Cancel button does.
        text, _, _ = dictate(worker, speech)
        if text != result["short"]["text"]:
            raise SystemExit(f"{model_id} did not recover after a cancelled recording.")
        quiet, _, _ = dictate(worker, np.zeros(32000, dtype=np.float32))
        result["silence"] = quiet
        if model["engine"] in {"cohere", "compact"} and quiet:
            raise SystemExit("Silence produced words.")
    finally:
        worker.close()
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--models", nargs="+", default=["cohere-nano-q4"])
    parser.add_argument("--devices", nargs="+", default=["vulkan", "cpu"])
    parser.add_argument("--engine", type=Path)
    parser.add_argument("--library", type=Path, help="Keep downloads here for a later run.")
    parser.add_argument("--output", type=Path, default=ROOT / "build/model-checks.json")
    args = parser.parse_args()
    if args.engine:
        sys.frozen, sys.executable = True, str(args.engine.resolve(strict=True))
    folder = args.library or Path(tempfile.mkdtemp(prefix="voiceprompt-models-"))
    library = ModelLibrary(folder)
    results = []
    try:
        for model_id in args.models:
            library.download(model_id)
            if library.thread: library.thread.join(1800)
            if not library.snapshot(model_id)["models"] or model_id not in library.records:
                raise SystemExit(f"{model_id} did not download: {library.job}")
            devices = args.devices if library.model(model_id)["engine"] in {"cohere", "compact", "nemotron"} else ["cpu"]
            for device in devices:
                results.append(check(library, model_id, device, args.engine))
                print(json.dumps(results[-1], indent=2), flush=True)
    finally:
        library.close()
        if not args.library: shutil.rmtree(folder, ignore_errors=True)
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(json.dumps(results, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
