"""One recording, read by the processor and by the graphics chip of this laptop.

It answers a question that no other computer can: whether both write the same
words here, and which one is faster.
"""
from __future__ import annotations

import copy
import time

import numpy as np

from voiceprompt import graphics

RATE = 16000
LONGEST = 30  # Seconds. Enough to judge, and short enough to wait for.


class Comparison:
    """What the interface shows while it runs and afterwards."""

    def __init__(self, source: str):
        self.source = source  # "recording" or "sample"
        self.state, self.step, self.verdict, self.message = "running", "", "", ""
        self.seconds = 0.0
        self.rows: list[dict] = []

    def public(self) -> dict:
        return {"source": self.source, "state": self.state, "step": self.step, "verdict": self.verdict, "message": self.message,
                "seconds": round(self.seconds, 1), "rows": [dict(row) for row in self.rows]}


def sound(chunks) -> np.ndarray:
    """A kept recording the way the model hears it."""
    from voiceprompt.audio import AudioProcessor
    processor = AudioProcessor(chunks[0][1], False)
    parts, length = [], 0
    for audio, _ in chunks:
        parts.append(processor.process(audio))
        length += len(parts[-1])
        if length > LONGEST * RATE:
            break
    parts.append(processor.process(np.empty(0, dtype=np.float32), final=True))
    return np.concatenate(parts)[:LONGEST * RATE]


def sample() -> np.ndarray:
    from voiceprompt.cohere import _warmup_audio
    return _warmup_audio()


def read(transcriber, audio: np.ndarray, cancelled) -> tuple[str, float]:
    transcriber.preload()
    transcriber.begin_session(None)
    began = time.monotonic()
    for start in range(0, len(audio), RATE // 10):
        if cancelled():
            raise InterruptedError
        transcriber.accept_audio(audio[start:start + RATE // 10])
    return transcriber.finish_session(), time.monotonic() - began


def run(comparison: Comparison, settings, audio: np.ndarray, *, create, cancelled, using=lambda transcriber: None) -> str:
    """Fills the comparison and returns the way that this chip can be trusted."""
    comparison.seconds = len(audio) / RATE
    found = {}

    def attempt(way: str, step: str) -> None:
        if cancelled():
            raise InterruptedError
        comparison.step = step
        chosen = copy.deepcopy(settings)
        chosen.nemotron_device = "cpu" if way == "cpu" else "vulkan"
        chosen.graphics_check, chosen.graphics_level = False, way
        transcriber = create(chosen)
        using(transcriber)
        row = {"way": way, "text": "", "seconds": 0.0, "wrong": 0, "problem": ""}
        try:
            row["text"], took = read(transcriber, audio, cancelled)
            row["seconds"] = round(took, 1)
            if way != "cpu" and transcriber.loaded_model.endswith("-cpu"):
                # The engine gave up on the chip by itself, so these aren't its words.
                raise RuntimeError
        except InterruptedError:
            raise
        except RuntimeError as exc:
            if cancelled():
                raise InterruptedError from None
            row["problem"] = str(exc) if way == "cpu" else "The graphics chip couldn't run this model."
            row["text"], row["seconds"] = "", 0.0
        finally:
            transcriber.close()
        if way != "cpu" and not row["problem"]:
            row["wrong"] = graphics.mistakes(row["text"], found["cpu"]["text"])
        found[way] = row
        comparison.rows.append(row)

    def good(way: str) -> bool:
        row = found[way]
        return not row["problem"] and graphics.trusted(row["text"], found["cpu"]["text"])

    attempt("cpu", "The processor is reading it…")
    if found["cpu"]["problem"]:
        raise RuntimeError(found["cpu"]["problem"])
    attempt("full", "The graphics chip is reading it…")
    if good("full"):
        return "full"
    attempt("careful", "The graphics chip is reading it again, more carefully…")
    return "careful" if good("careful") else "cpu"


def verdict(comparison: Comparison, level: str) -> None:
    rows = {row["way"]: row for row in comparison.rows}
    comparison.state, comparison.step, comparison.verdict = "done", "", level
    if level == "cpu":
        ran = any(row["way"] != "cpu" and not row["problem"] for row in comparison.rows)
        comparison.message = f"Your graphics chip {'gets words wrong' if ran else 'cannot run this model'}, so the processor writes your text from now on."
        return
    row = rows[level]
    count = row["wrong"]
    same = "exactly the same words as" if not count else f"all but {'one word' if count == 1 else f'{count} words'} the same as"
    faster = rows["cpu"]["seconds"] / row["seconds"] if row["seconds"] else 0
    speed = f", {faster:.1f} times as fast" if faster >= 1.15 else ", but more slowly" if 0 < faster < 0.87 else ", about as fast"
    comparison.message = f"Your graphics chip writes {same} the processor{speed}." + (
        " It needs the careful way, which VoicePrompt now uses." if level == "careful" else "")
