"""Today's dictation totals: three numbers on this computer, never any text."""
from __future__ import annotations

import json
from datetime import date
from pathlib import Path


class DailyUsage:
    def __init__(self, path: Path, today=date.today) -> None:
        self.path, self._today = path, today
        self._data = None

    def _empty(self) -> dict:
        return {"date": self._today().isoformat(), "words": 0, "recordings": 0, "seconds": 0.0}

    def _current(self) -> dict:
        if self._data is None:
            self._data = self._empty()
            try:
                saved = json.loads(self.path.read_text(encoding="utf-8"))
                if saved["date"] == self._data["date"]:
                    self._data.update(words=max(0, int(saved["words"])), recordings=max(0, int(saved["recordings"])),
                                      seconds=max(0.0, float(saved["seconds"])))
            except (OSError, ValueError, KeyError, TypeError):
                pass  # Totals are a nicety; an unreadable file starts again.
        elif self._data["date"] != self._today().isoformat():
            self._data = self._empty()
        return self._data

    def snapshot(self) -> dict:
        data = self._current()
        return {"words": data["words"], "recordings": data["recordings"], "seconds": round(data["seconds"], 1)}

    def add(self, text: str, seconds: float) -> None:
        data = self._current()
        data["words"] += len(text.split())
        data["recordings"] += 1
        data["seconds"] += max(0.0, seconds)
        try:
            temporary = self.path.with_suffix(".tmp")
            temporary.write_text(json.dumps(data), encoding="utf-8")
            temporary.replace(self.path)
        except OSError:
            pass
