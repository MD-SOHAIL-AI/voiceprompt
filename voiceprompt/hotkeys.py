"""The system-wide keyboard hook: dictation, single-press shortcuts and choosing keys.

Windows calls the filter for every key on the computer, so it only compares key
codes and never keeps or passes on what is typed.
"""
from __future__ import annotations

from collections.abc import Callable, Mapping
import queue
import threading
import time

from voiceprompt.keys import ESCAPE, FAMILY, MODIFIERS, compose, parse, refusal, warning

_INJECTED = 0x10
_KEY_DOWN = {0x0100, 0x0104}  # WM_KEYDOWN and WM_SYSKEYDOWN
_ALTGR_CONTROL = 0x21D  # Windows invents this left Ctrl in front of a right Alt.
OWN_INPUT = 0x56505254  # Marks the keys that VoicePrompt sends itself.
_REPEAT_GAP = 1.5  # A held key repeats sooner than this, even at the slowest setting.


def _listener(event_filter):
    from pynput import keyboard
    return keyboard.Listener(win32_event_filter=event_filter)


def _is_down(code: int) -> bool:
    from voiceprompt.windows import key_down
    return key_down(code)


class PushToTalkHotkey:
    """One key or combination to dictate, and others that do one thing when pressed."""

    def __init__(self, hotkey: str, on_press: Callable[[], None], on_release: Callable[[], None], *,
                 on_cancel: Callable[[], None] | None = None, can_cancel: Callable[[], bool] = lambda: False,
                 shortcuts: Mapping[str, Callable[[], None]] | None = None,
                 is_down: Callable[[int], bool] = _is_down, accept_injected: bool = False) -> None:
        self.hotkey = hotkey
        self.on_press, self.on_release = on_press, on_release
        self.on_cancel, self.can_cancel = on_cancel or (lambda: None), can_cancel
        self._target = parse(hotkey)
        self._shortcuts = [(parse(name), action) for name, action in (shortcuts or {}).items() if name]
        self._is_down, self._accept_injected = is_down, accept_injected
        self._escape_held = False
        self._pressed = False
        self._swallowed: dict[int, float] = {}  # Keys kept from other apps, and when they last repeated.
        self._listener = None
        self._events = queue.SimpleQueue()
        self._stop = threading.Event()
        self._dispatch = None
        self._changed_at = 0.0
        #: Counts keys and clicks that may have changed text in another app.
        self.touched = 0
        self.watch_clicks = False

    @property
    def pressed(self):
        return self._pressed

    def start(self) -> None:
        self._stop.clear()
        self._events = queue.SimpleQueue()
        self._pressed = self._escape_held = False
        self._swallowed.clear()
        self._dispatch = threading.Thread(target=self._dispatch_events, name="hotkey-events", daemon=True)
        self._dispatch.start()
        self._listener = _listener(self._filter)
        self._listener.start()

    def stop(self) -> None:
        self._stop.set()
        if self._listener:
            self._listener.stop()
            self._listener = None
        self._pressed = False
        if self._dispatch and self._dispatch is not threading.current_thread():
            self._dispatch.join(timeout=1)

    def _dispatch_events(self):
        from voiceprompt.windows import clicked, desktop_available, quiet_menus
        while not self._stop.is_set():
            try:
                event = self._events.get(timeout=0.05)
            except queue.Empty:
                # Outside the hook, after key state has settled.
                if self.watch_clicks and clicked():
                    self.touched += 1
                if self._pressed and time.monotonic() - self._changed_at > 0.15 and self._release_was_lost(desktop_available):
                    self._release()
                continue
            action, quiet = event
            try:
                if quiet:
                    quiet_menus()
                {"press": self.on_press, "release": self.on_release, "cancel": self.on_cancel}.get(action, action)()
            except Exception:
                # A consumer failure must not terminate the system-wide hook.
                import logging
                logging.getLogger(__name__).exception("Hotkey action failed")

    def _release_was_lost(self, desktop_available) -> bool:
        """The lock screen and administrator prompts hide releases from every app.

        A key that is kept from other apps never counts as down, so only its
        modifiers can be asked for.
        """
        if self._target.key is not None and not desktop_available():
            return True
        return any(not any(self._is_down(code) for code in group) for group in self._target.modifiers)

    def _takes_escape(self, message: int, data) -> bool:
        """Esc belongs to the recording while one runs, and to other apps otherwise.

        Swallowing it also keeps a held Ctrl plus Esc from opening Start.
        """
        if data.vkCode != ESCAPE:
            return False
        if message not in _KEY_DOWN:
            held, self._escape_held = self._escape_held, False
            return held
        if not self._escape_held:
            if self._foreign(data) or not self.can_cancel():
                return False
            self._escape_held = True
            self._events.put(("cancel", False))
        return True

    def _foreign(self, data) -> bool:
        return bool(data.flags & _INJECTED) and not self._accept_injected

    def _filter(self, message: int, data) -> bool:
        listener = self._listener
        if (self._takes_escape(message, data) or self._takes(message in _KEY_DOWN, data)) and listener is not None:
            listener.suppress_event()  # Raises, which ends this event.
        return False  # Nothing else in this app listens to keys.

    def _takes(self, down: bool, data) -> bool:
        """Follow one key event. True keeps it from other apps."""
        code = data.vkCode
        if getattr(data, "dwExtraInfo", 0) == OWN_INPUT:
            return False
        if self._foreign(data):
            # Text expanders and remapping tools change text too.
            self.touched += down
            return False
        if getattr(data, "scanCode", 0) == _ALTGR_CONTROL:
            return False
        if not down:
            if self._pressed and code in self._target.codes and self._let_go(code):
                self._release()
            taken = code in self._swallowed
            self._swallowed.pop(code, None)
            return taken
        now = time.monotonic()
        if code in self._swallowed:
            last, self._swallowed[code] = self._swallowed[code], now
            if now - last <= _REPEAT_GAP:
                return True
            # The release was hidden from us, so this is a new press.
            del self._swallowed[code]
            if self._pressed and code == self._target.key:
                self._release()
        if self._matches(self._target, code):
            if not self._pressed:
                self._pressed = True
                self._changed_at = now
                self._events.put(("press", self._target.opens_menus))
            return self._keep(code)
        for shortcut, action in self._shortcuts:
            if shortcut.key is not None and self._matches(shortcut, code):
                self._events.put((action, shortcut.opens_menus))
                return self._keep(code)
        if code not in FAMILY:
            self.touched += 1
        return False

    def _keep(self, code: int) -> bool:
        """Other apps still see modifiers, or their own shortcuts would break."""
        if code in FAMILY:
            return False
        self._swallowed[code] = time.monotonic()
        return True

    def _matches(self, shortcut, code: int) -> bool:
        if shortcut.key is None:
            if code not in shortcut.codes:
                return False
            others = [group for group in shortcut.modifiers if code not in group]
            if not others:
                return True  # One modifier on its own, whatever else is held.
        elif code != shortcut.key:
            return False
        else:
            others = shortcut.modifiers
        wanted = {FAMILY[group[0]] for group in shortcut.modifiers}
        return all(any(self._is_down(key) for key in group) for group in others) and not any(
            self._is_down(key) for family, keys in MODIFIERS.items() if family not in wanted for key in keys)

    def _let_go(self, code: int) -> bool:
        if code == self._target.key:
            return True
        group = next(group for group in self._target.modifiers if code in group)
        return not any(self._is_down(key) for key in group if key != code)

    def _release(self) -> None:
        self._pressed = False
        self._changed_at = time.monotonic()
        self._events.put(("release", False))


class KeyCapture:
    """Listens for the next key or combination and keeps it from every app.

    It is a hook of its own in front of the other one, so the current shortcut
    does nothing meanwhile. It gives the keyboard back as soon as VoicePrompt is
    no longer in front, when Esc is pressed, or after a short wait.
    """

    TIMEOUT, RELEASE_TIMEOUT = 15.0, 3.0

    def __init__(self, *, in_front: Callable[[], bool] = lambda: True, is_down: Callable[[int], bool] = _is_down,
                 accept_injected: bool = False) -> None:
        self._in_front, self._is_down, self._accept_injected = in_front, is_down, accept_injected
        self._allowed: Callable[[str], str] = lambda name: ""
        self._listener = None
        self._timer: threading.Timer | None = None
        self._lock = threading.RLock()
        self._down: list[int] = []  # Held keys that other apps know nothing about.
        self._most: list[int] = []
        self._ending = ""
        self.state, self.keys, self.value, self.problem, self.warning = "idle", "", "", "", ""

    def public(self) -> dict | None:
        if self.state == "idle":
            return None
        return {"state": self.state, "keys": self.keys, "value": self.value, "problem": self.problem, "warning": self.warning}

    def start(self, allowed: Callable[[str], str] | None = None) -> None:
        """``allowed`` says why a usable shortcut does not fit here, or nothing."""
        with self._lock:
            self.stop()
            self._allowed = allowed or (lambda name: "")
            self._down, self._most, self._ending = [], [], ""
            self.state, self.keys, self.value, self.problem, self.warning = "listening", "", "", "", ""
            self._wait(self.TIMEOUT, self.cancel)
            self._listener = _listener(self._filter)
            self._listener.start()

    def stop(self) -> None:
        with self._lock:
            self._finish("idle")

    def cancel(self) -> None:
        with self._lock:
            if self.state == "listening":
                self._finish("cancelled")

    def _wait(self, seconds: float, then: Callable[[], None]) -> None:
        if self._timer:
            self._timer.cancel()
        self._timer = threading.Timer(seconds, then)
        self._timer.daemon = True
        self._timer.start()

    def _end(self, state: str) -> None:
        """The choice is made, but the keys are still held. Without this wait they
        would reach the app in front, or start the new shortcut at once."""
        self._ending = state
        self._wait(self.RELEASE_TIMEOUT, lambda: self._finish(state))

    def _finish(self, state: str) -> None:
        with self._lock:
            self.state, self.keys, self._ending, self._down = state, "", "", []
            if self._timer:
                self._timer.cancel()
                self._timer = None
            listener, self._listener = self._listener, None
            if listener:
                listener.stop()

    def _filter(self, message: int, data) -> bool:
        listener = self._listener
        if self.takes(message in _KEY_DOWN, data) and listener is not None:
            listener.suppress_event()  # Raises, which ends this event.
        return False

    def takes(self, down: bool, data) -> bool:
        if data.flags & _INJECTED and not self._accept_injected or getattr(data, "scanCode", 0) == _ALTGR_CONTROL:
            return False
        with self._lock:
            if self.state != "listening":
                return False
            if not self._in_front():
                self._finish("cancelled")
                return False
            code = data.vkCode
            if down:
                if code not in self._down:
                    self._down.append(code)
                    if not self._ending:
                        self._pressed(code)
                return True
            if code not in self._down:
                return False  # It was already held when this began.
            self._down.remove(code)
            if not self._ending and code in FAMILY and self._most:
                most, self._most = self._most, []
                self._offer(compose(most))
            if self._ending:
                if not self._down:
                    self._finish(self._ending)
            else:
                self._show()
            return True

    def _pressed(self, code: int) -> None:
        held = self._held()
        if code in FAMILY:
            self._most, self.problem = held, ""
        elif code == ESCAPE and not held:
            self._end("cancelled")
        else:
            self._most = []
            self._offer(compose(held, code))
        if not self._ending:
            self._show()

    def _held(self) -> list[int]:
        """Modifiers count too when they went down before this could listen."""
        return [code for code in FAMILY if code in self._down or self._is_down(code)]

    def _show(self) -> None:
        held = self._held()
        self.keys = "+".join(family for family, codes in MODIFIERS.items() if any(code in held for code in codes))

    def _offer(self, name: str) -> None:
        self.problem = refusal(name) or self._allowed(name)
        if not self.problem:
            self.keys, self.value, self.warning = name, name, warning(name)
            self._end("done")
