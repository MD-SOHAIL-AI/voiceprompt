"""Own hotkeys, undo, copying a selection and the key vault, on real Windows.

It presses keys and uses the clipboard and Credential Manager, so it only runs on
a disposable GitHub-hosted runner, with Notepad as the other app.
"""
import ctypes as c
from ctypes import wintypes as w
import json
import os
from pathlib import Path
import subprocess
import sys
import time
import uuid

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

CTRL, SHIFT, ALT, SPACE, ESCAPE = 0xA2, 0xA0, 0xA4, 0x20, 0x1B


def until(ready, what, seconds=5.0, seen=lambda: ""):
    deadline = time.monotonic() + seconds
    while not ready():
        if time.monotonic() > deadline:
            raise AssertionError(f"Timed out: {what}. {seen()}")
        time.sleep(.01)


def main():
    if sys.platform != "win32" or os.environ.get("RUNNER_ENVIRONMENT") != "github-hosted":
        raise SystemExit("This check presses real keys. It only runs on a GitHub-hosted Windows runner.")
    from pynput.keyboard import Controller, KeyCode
    from voiceprompt import vault
    from voiceprompt.hotkeys import KeyCapture, PushToTalkHotkey
    from voiceprompt.injector import TextInjector
    from voiceprompt.last_paste import LastPaste
    from voiceprompt.windows import foreground_window, key_down, undo_shortcut
    import pyperclip
    user = c.WinDLL("user32")
    user.FindWindowExW.argtypes = [w.HWND, w.HWND, w.LPCWSTR, w.LPCWSTR]
    user.FindWindowExW.restype = w.HWND
    user.SendMessageW.argtypes = [w.HWND, c.c_uint, w.WPARAM, c.c_void_p]
    user.GetWindowThreadProcessId.argtypes = [w.HWND, c.POINTER(w.DWORD)]
    user.SetForegroundWindow.argtypes = [w.HWND]
    keyboard, checks = Controller(), []

    def press(*codes):
        for code in codes:
            keyboard.press(KeyCode.from_vk(code))
            time.sleep(.03)

    def release(*codes):
        for code in reversed(codes):
            keyboard.release(KeyCode.from_vk(code))
            time.sleep(.03)

    notepad = subprocess.Popen(["notepad.exe"])
    hotkey = capture = None
    try:
        found = []

        def edit():
            window = None
            while window := user.FindWindowExW(None, window, "Notepad", None):
                for kind in ("Edit", "RichEditD2DPT"):
                    if box := user.FindWindowExW(window, None, kind, None):
                        found[:] = [window, box]
                        return True
            return False
        until(edit, "Notepad opened", 20)
        window, box = found

        def text():
            data = c.create_unicode_buffer(4096)
            user.SendMessageW(box, 0x0D, 4096, c.cast(data, c.c_void_p))
            return data.value

        def front():
            user.SetForegroundWindow(window)
            return foreground_window() == window
        until(front, "Notepad came to the front")

        events = []
        hotkey = PushToTalkHotkey("ctrl+shift+space", lambda: events.append("press"), lambda: events.append("release"),
                                  shortcuts={"ctrl+alt+u": lambda: events.append("undo")}, accept_injected=True)
        hotkey.start()
        hotkey._listener.wait()
        press(CTRL, SHIFT, SPACE)
        until(lambda: events == ["press"], "the combination starts dictation")
        release(SPACE)
        until(lambda: events == ["press", "release"], "letting go of one key finishes it")
        release(CTRL, SHIFT)
        press(CTRL, ALT, 0x55)
        release(CTRL, ALT, 0x55)
        until(lambda: events[-1] == "undo", "a single-press key works beside it")
        time.sleep(.3)
        assert text() == "", f"A hotkey reached the app: {text()!r}"
        press(SPACE)
        release(SPACE)
        until(lambda: text() == " ", "the same key alone still types")
        assert events == ["press", "release", "undo"], events
        press(0x08)
        release(0x08)
        until(lambda: text() == "", "Backspace works")
        checks.append("a combination starts and finishes dictation, and nothing of it reaches the app")

        capture = KeyCapture(accept_injected=True)
        press(CTRL)  # Held before anything listens, as an impatient person would.
        capture.start()
        capture._listener.wait()
        time.sleep(.3)
        press(SHIFT, SPACE)
        release(CTRL, SHIFT, SPACE)
        until(lambda: capture.state == "done", "choosing a combination", seen=lambda: f"{capture.public()} {capture._down} {events} {text()!r}")
        assert capture.value == "ctrl+shift+space", capture.value
        assert events == ["press", "release", "undo"], "Choosing a key started dictation"
        capture.start()
        capture._listener.wait()
        time.sleep(.3)
        press(ESCAPE)
        release(ESCAPE)
        until(lambda: capture.state == "cancelled", "Esc leaves the choice", seen=lambda: f"{capture.public()} {capture._down} {capture._held()}")
        assert text() == ""
        checks.append("choosing a key keeps it from the app and from the hotkey in use, and Esc cancels")

        pyperclip.copy("copied before")
        until(lambda: not any(map(key_down, (CTRL, SHIFT, ALT))), "all keys are up")
        injector = TextInjector(receipts=True)
        injector.inject("Typed by hand. ", target_window=window)
        until(lambda: text() == "Typed by hand. ", "the first text landed")
        time.sleep(.6)
        injector.inject("A whole dictation.", target_window=window)
        until(lambda: text().endswith("A whole dictation."), "the dictation landed")
        paste = LastPaste(window, False, hotkey, hotkey.touched, injector.receipt, time.monotonic())
        until(lambda: not paste.objection(window, hotkey), "the app confirmed the paste")
        undo_shortcut()
        until(lambda: "A whole dictation." not in text(), "Undo took the dictation back")
        time.sleep(.5)
        assert pyperclip.paste() == "copied before", "The clipboard was not put back"
        injector.inject("Second one.", target_window=window)
        until(lambda: text().endswith("Second one."), "the second dictation landed")
        paste = LastPaste(window, False, hotkey, hotkey.touched, injector.receipt, time.monotonic())
        press(0x41)
        release(0x41)
        until(lambda: "typed" in paste.objection(window, hotkey), "typing afterwards is noticed")
        checks.append("Undo takes back a paste, and refuses once something was typed after it")

        time.sleep(.6)
        press(CTRL, 0x41)
        release(CTRL, 0x41)
        until(lambda: not key_down(CTRL), "Ctrl is up")
        whole = text()
        picked = injector.copy_selection(window)
        assert picked.replace("\r\n", "\n").strip() == whole.replace("\r\n", "\n").strip(), (picked, whole)
        assert pyperclip.paste() == "copied before", "Reading the selection changed the clipboard"
        checks.append("the selected text is read, and the clipboard is put back")

        name = f"check-{uuid.uuid4().hex}"
        assert not vault._kept_in_memory()
        try:
            vault.save(name, "sample-key-1234567890")
            assert vault.read(name) == "sample-key-1234567890"
        finally:
            vault.remove(name)
        assert vault.read(name) == ""
        checks.append("Windows Credential Manager keeps, returns and forgets a key")
    finally:
        for code in (CTRL, SHIFT, ALT, SPACE, ESCAPE):
            if key_down(code):
                keyboard.release(KeyCode.from_vk(code))
        if hotkey:
            hotkey.stop()
        if capture:
            capture.stop()
        notepad.kill()
    report = {"passed": True, "checks": checks}
    target = Path(__file__).resolve().parents[1] / "build/key-checks.json"
    target.parent.mkdir(exist_ok=True)
    target.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report))


if __name__ == "__main__":
    main()
