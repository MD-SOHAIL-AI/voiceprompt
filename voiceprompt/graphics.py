"""Does this graphics chip hear what the processor hears?

The same model runs on both, so both should write the same words. Some graphics
drivers calculate slightly wrong for some chips, and nothing says so: the text
just gets worse. So every load reads one bundled recording aloud to the model.
When the words are not the known ones, a more careful way of using the graphics
is tried, and the processor after that. What was found is kept for this chip and
its driver, and looked for again when either changes.
"""
from __future__ import annotations

import json
import logging
import os
from pathlib import Path
import re
import sys

LEVELS = ("full", "careful", "cpu")
# Shortcuts in the graphics code that have been wrong on some chips. Without them
# it is a little slower and does the plain sums.
CAREFUL = {name: "1" for name in ("GGML_VK_DISABLE_INTEGER_DOT_PRODUCT", "GGML_VK_DISABLE_FUSION", "GGML_VK_DISABLE_GRAPH_OPTIMIZE",
                                  "GGML_VK_DISABLE_COOPMAT", "GGML_VK_DISABLE_COOPMAT2")}
# What each model writes on the processor for assets/nemotron-warmup.wav.
KNOWN: dict[str, str] = json.loads((Path(__file__).parent / "assets/graphics-check.json").read_text(encoding="utf-8"))


class GraphicsMistakes(RuntimeError):
    """The graphics chip wrote other words than the processor does."""


def words(text: str) -> list[str]:
    return re.findall(r"[^\W_]+(?:'[^\W_]+)?", text.casefold())


def mistakes(said: str, known: str) -> int:
    """Words that are wrong, missing or invented."""
    said, known = words(said), words(known)
    row = list(range(len(said) + 1))
    for i, right in enumerate(known, 1):
        before, row[0] = row[0], i
        for j, heard in enumerate(said, 1):
            before, row[j] = row[j], min(row[j] + 1, row[j - 1] + 1, before + (heard != right))
    return row[-1]


def trusted(said: str, known: str) -> bool:
    """Two chips may round differently, so a few words may differ."""
    return mistakes(said, known) <= max(3, len(words(known)) // 12)


checking = True  # False in the worker of a comparison, which shows what the chip really writes.


def check(model: str, said: str) -> None:
    if checking and model in KNOWN and not trusted(said, KNOWN[model]):
        raise GraphicsMistakes(f"{mistakes(said, KNOWN[model])} wrong words")


def chip() -> str:
    """The graphics chips of this computer with their driver versions."""
    if sys.platform != "win32":
        return ""
    import winreg
    found = []
    try:
        with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, r"SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}") as root:
            for number in range(32):
                try:
                    with winreg.OpenKey(root, f"{number:04}") as key:
                        found.append(" ".join(str(winreg.QueryValueEx(key, name)[0]) for name in ("DriverDesc", "DriverVersion")))
                except OSError:
                    continue
    except OSError:
        pass
    return "; ".join(sorted(found))


class Trust:
    """What was found out about this chip, for each speech engine."""

    def __init__(self, path: Path, chip=chip):
        self.path, self._chip = path, chip
        self._name: str | None = None

    @property
    def chip(self) -> str:
        if self._name is None:
            self._name = self._chip()
        return self._name

    def _read(self) -> dict:
        try:
            saved = json.loads(self.path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return {}
        same = isinstance(saved, dict) and saved.get("chip") == self.chip and isinstance(saved.get("levels"), dict)
        return {name: level for name, level in saved["levels"].items() if level in LEVELS} if same else {}

    def level(self, engine: str) -> str:
        return self._read().get(engine, "full")

    def remember(self, engine: str, level: str) -> None:
        levels = self._read()
        if levels.get(engine, "full") == level:
            return
        levels[engine] = level
        temporary = self.path.with_suffix(".tmp")
        try:
            temporary.write_text(json.dumps({"chip": self.chip, "levels": levels}), encoding="utf-8")
            os.replace(temporary, self.path)
        except OSError:
            logging.getLogger(__name__).warning("The graphics check could not be saved.")


def engine(backend: str) -> str:
    """The name under which a finding is kept. A new engine is checked afresh."""
    if backend == "nemotron":
        from voiceprompt.nemotron_assets import RUNTIMES
        return RUNTIMES["vulkan"].name
    return f"{backend} transcribe-cpp 0.6.0"


_trust: Trust | None = None


def trust() -> Trust:
    global _trust
    if _trust is None:
        from voiceprompt.config import config_dir
        _trust = Trust(config_dir() / "graphics-check.json")
    return _trust
