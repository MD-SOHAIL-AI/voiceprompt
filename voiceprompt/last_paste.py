"""What VoicePrompt pasted last, and whether taking it back is still safe.

Undo asks the other app to undo its last change. That is the dictation only as
long as nothing else has touched the text since, so any doubt means no.
"""
from __future__ import annotations

from dataclasses import dataclass
import time

KEEP_SECONDS = 300


@dataclass
class LastPaste:
    window: int
    terminal: bool
    hook: object  # Counts typing and clicks in other apps.
    touched: int
    receipt: object  # Set once the app has read the pasted text.
    at: float

    def objection(self, window: int, hook, *, now: float | None = None) -> str:
        """Why nothing may be removed, or an empty string."""
        if self.terminal:
            return "Undo doesn't work in a terminal, so nothing was removed."
        if window != self.window:
            return "You're in another window now, so nothing was removed."
        if hook is not self.hook or hook.touched != self.touched:
            return "You typed or clicked after it, so nothing was removed."
        if self.receipt is None or not self.receipt.is_set():
            return "That app didn't confirm the paste, so nothing was removed."
        if (time.monotonic() if now is None else now) - self.at > KEEP_SECONDS:
            return "That was more than 5 minutes ago, so nothing was removed."
        return ""
