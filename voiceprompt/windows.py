"""Small Windows adapters; no UI toolkit or model imports."""
import ctypes
import os
import re
import sys


def foreground_window():
    if sys.platform != "win32":
        return 0
    library = ctypes.windll.user32
    library.GetForegroundWindow.restype = ctypes.c_void_p
    return library.GetForegroundWindow() or 0


def is_voiceprompt_window(handle):
    if not handle:
        return True
    if sys.platform != "win32":
        return False
    from ctypes import wintypes
    library = ctypes.windll.user32
    library.GetWindowThreadProcessId.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.DWORD)]
    library.GetWindowThreadProcessId.restype = wintypes.DWORD
    process = wintypes.DWORD()
    library.GetWindowThreadProcessId(handle, ctypes.byref(process))
    try:
        desktop = int(os.environ.get("VOICEPROMPT_DESKTOP_PID", "0"))
    except ValueError:
        desktop = 0
    return process.value in {os.getpid(), desktop} or not process.value


# What people call their apps, and how they write in them.
_APPS = {
    "code": ("VS Code", "code"), "code - insiders": ("VS Code", "code"), "cursor": ("Cursor", "code"),
    "windsurf": ("Windsurf", "code"), "devenv": ("Visual Studio", "code"), "idea64": ("IntelliJ IDEA", "code"),
    "pycharm64": ("PyCharm", "code"), "webstorm64": ("WebStorm", "code"), "clion64": ("CLion", "code"),
    "studio64": ("Android Studio", "code"), "sublime_text": ("Sublime Text", "code"), "notepad++": ("Notepad++", "code"),
    "windowsterminal": ("Terminal", "code"), "cmd": ("Command Prompt", "code"), "powershell": ("PowerShell", "code"),
    "pwsh": ("PowerShell", "code"), "wezterm-gui": ("WezTerm", "code"), "alacritty": ("Alacritty", "code"),
    "mintty": ("Git Bash", "code"), "zed": ("Zed", "code"),
    "whatsapp": ("WhatsApp", "chat"), "whatsapp.root": ("WhatsApp", "chat"), "slack": ("Slack", "chat"),
    "discord": ("Discord", "chat"), "telegram": ("Telegram", "chat"), "ms-teams": ("Teams", "chat"),
    "teams": ("Teams", "chat"), "signal": ("Signal", "chat"), "messenger": ("Messenger", "chat"),
    "outlook": ("Outlook", "email"), "olk": ("Outlook", "email"), "thunderbird": ("Thunderbird", "email"),
    "hxoutlook": ("Mail", "email"),
    "chrome": ("Chrome", "other"), "msedge": ("Edge", "other"), "firefox": ("Firefox", "other"),
    "brave": ("Brave", "other"), "opera": ("Opera", "other"), "vivaldi": ("Vivaldi", "other"), "arc": ("Arc", "other"),
    "notepad": ("Notepad", "other"), "winword": ("Word", "other"), "excel": ("Excel", "other"),
    "powerpnt": ("PowerPoint", "other"), "onenote": ("OneNote", "other"), "obsidian": ("Obsidian", "other"),
    "notion": ("Notion", "other"), "claude": ("Claude", "other"), "chatgpt": ("ChatGPT", "other"), "explorer": ("Windows", "other"),
}
_BROWSERS = {"chrome", "msedge", "firefox", "brave", "opera", "vivaldi", "arc"}
# Sites named by the last or first part of a tab title. Nothing else of the title is kept.
_SITES = {
    "gmail": ("Gmail", "email"), "outlook": ("Outlook", "email"), "whatsapp": ("WhatsApp", "chat"),
    "whatsapp web": ("WhatsApp", "chat"), "slack": ("Slack", "chat"), "discord": ("Discord", "chat"),
    "telegram": ("Telegram", "chat"), "telegram web": ("Telegram", "chat"), "microsoft teams": ("Teams", "chat"),
    "messenger": ("Messenger", "chat"), "instagram": ("Instagram", "chat"), "chatgpt": ("ChatGPT", "other"),
    "claude": ("Claude", "other"), "gemini": ("Gemini", "other"), "google gemini": ("Gemini", "other"),
    "github": ("GitHub", "other"), "leetcode": ("LeetCode", "code"), "codeforces": ("Codeforces", "code"),
    "google docs": ("Google Docs", "other"),
}


def describe_application(program: str, title: str = "") -> dict:
    """The name and kind of an app, from its program name and window title."""
    stem = program.replace("/", "\\").rsplit("\\", 1)[-1]
    stem = stem[:-4] if stem.casefold().endswith(".exe") else stem
    key = stem.casefold()
    if key in _BROWSERS or key in {"applicationframehost", "msedgewebview2"}:
        # "Inbox (3) - me@example.com - Gmail - Google Chrome", "(2) WhatsApp"
        parts = [part.strip() for part in re.split(r" [-–—|·•/] ", title)]
        for part in reversed(parts):
            site = _SITES.get(re.sub(r"^\(\d+\+?\) ", "", part).casefold())
            if site:
                return {"name": site[0], "kind": site[1]}
        if key not in _BROWSERS:
            return {"name": parts[-1][:40] if key == "applicationframehost" and len(parts) == 1 else "", "kind": "other"}
    if key in _APPS:
        name, kind = _APPS[key]
        return {"name": name, "kind": kind}
    name = re.sub(r"[\W_]+", " ", stem).strip()[:40]
    return {"name": name[:1].upper() + name[1:], "kind": "other"}


def window_application(handle) -> dict:
    """Which app a window belongs to. An unknown app has an empty name."""
    unknown = {"name": "", "kind": "other"}
    if sys.platform != "win32" or not handle:
        return unknown
    try:
        from ctypes import wintypes
        user, kernel = ctypes.WinDLL("user32"), ctypes.WinDLL("kernel32")
        user.GetWindowThreadProcessId.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.DWORD)]
        user.GetWindowTextW.argtypes = [wintypes.HWND, wintypes.LPWSTR, ctypes.c_int]
        kernel.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
        kernel.OpenProcess.restype = wintypes.HANDLE
        kernel.CloseHandle.argtypes = [wintypes.HANDLE]
        kernel.QueryFullProcessImageNameW.argtypes = [wintypes.HANDLE, wintypes.DWORD, wintypes.LPWSTR, ctypes.POINTER(wintypes.DWORD)]
        process = wintypes.DWORD()
        user.GetWindowThreadProcessId(handle, ctypes.byref(process))
        query = kernel.OpenProcess(0x1000, False, process.value)  # Limited information, also for protected apps.
        if not query:
            return unknown
        try:
            size = wintypes.DWORD(1024)
            path = ctypes.create_unicode_buffer(size.value)
            if not kernel.QueryFullProcessImageNameW(query, 0, path, ctypes.byref(size)):
                return unknown
        finally:
            kernel.CloseHandle(query)
        title = ctypes.create_unicode_buffer(512)
        user.GetWindowTextW(handle, title, 512)
        return describe_application(path.value, title.value)
    except (OSError, AttributeError, ValueError):
        return unknown


def is_terminal(handle) -> bool:
    """Undo means something else in a terminal, such as pausing a program."""
    if sys.platform != "win32" or not handle:
        return False
    from ctypes import wintypes
    user = ctypes.WinDLL("user32")
    user.GetClassNameW.argtypes = [wintypes.HWND, wintypes.LPWSTR, ctypes.c_int]
    kind = ctypes.create_unicode_buffer(256)
    user.GetClassNameW(handle, kind, 256)
    return kind.value in {"ConsoleWindowClass", "PseudoConsoleWindow", "CASCADIA_HOSTING_WINDOW_CLASS",
                          "org.wezfurlong.wezterm", "mintty"} or window_application(handle)["name"] in {
                              "Terminal", "Command Prompt", "PowerShell", "WezTerm", "Alacritty", "Git Bash"}


def modifiers_down():
    if sys.platform != "win32":
        return False
    return any(ctypes.windll.user32.GetAsyncKeyState(key) & 0x8000 for key in (0x10, 0x11, 0x12, 0x5B, 0x5C))


def key_down(code):
    return bool(ctypes.windll.user32.GetAsyncKeyState(code) & 0x8000) if sys.platform == "win32" else False


def clicked():
    """Whether a mouse button is down, or went down since the last question."""
    if sys.platform != "win32":
        return False
    return any([ctypes.windll.user32.GetAsyncKeyState(button) & 0x8001 for button in (1, 2, 4)])


def desktop_available():
    """False on the lock screen and behind an administrator prompt."""
    if sys.platform != "win32":
        return True
    library = ctypes.windll.user32
    library.OpenInputDesktop.restype = ctypes.c_void_p
    library.CloseDesktop.argtypes = [ctypes.c_void_p]
    desktop = library.OpenInputDesktop(0, False, 0x0100)  # Permission to switch to it.
    if desktop:
        library.CloseDesktop(desktop)
    return bool(desktop)


def restore_destination(handle):
    """Only called by an explicit user paste action, never by a background job."""
    if sys.platform != "win32" or not handle or is_voiceprompt_window(handle):
        return False
    from ctypes import wintypes
    user = ctypes.windll.user32
    if foreground_window() == handle:
        return True
    user.IsWindow.argtypes = [wintypes.HWND]
    user.SetForegroundWindow.argtypes = [wintypes.HWND]
    return bool(user.IsWindow(handle) and user.SetForegroundWindow(handle))


def paste_shortcut():
    _press((0xA2, 0x56), "Windows could not paste into this application. Your text is available to Copy in VoicePrompt.")


def copy_shortcut():
    _press((0xA2, 0x43), "Windows could not copy from this application.")


def undo_shortcut():
    _press((0xA2, 0x5A), "Windows could not send Undo to this application.")


def quiet_menus():
    """An unused key while Alt or Win is held, so that letting go opens no menu."""
    _press((0xE8,), "")


def _press(codes, problem):
    """Press keys together and let go, with the pointer-sized Win32 INPUT layout."""
    from ctypes import wintypes
    from voiceprompt.hotkeys import OWN_INPUT
    class KeyboardInput(ctypes.Structure):
        _fields_ = [("vk", wintypes.WORD), ("scan", wintypes.WORD), ("flags", wintypes.DWORD),
                    ("time", wintypes.DWORD), ("extra", ctypes.c_size_t)]
    class MouseInput(ctypes.Structure):
        _fields_ = [("x", wintypes.LONG), ("y", wintypes.LONG), ("data", wintypes.DWORD),
                    ("flags", wintypes.DWORD), ("time", wintypes.DWORD), ("extra", ctypes.c_size_t)]
    class InputUnion(ctypes.Union):
        _fields_ = [("keyboard", KeyboardInput), ("mouse", MouseInput)]
    class Input(ctypes.Structure):
        _anonymous_ = ("payload",)
        _fields_ = [("type", wintypes.DWORD), ("payload", InputUnion)]
    steps = [(code, 0) for code in codes] + [(code, 2) for code in reversed(codes)]
    inputs = (Input * len(steps))(*[Input(1, InputUnion(keyboard=KeyboardInput(code, 0, flags, 0, OWN_INPUT)))
                                   for code, flags in steps])
    library = ctypes.WinDLL("user32", use_last_error=True)
    library.SendInput.argtypes = [wintypes.UINT, ctypes.POINTER(Input), ctypes.c_int]
    library.SendInput.restype = wintypes.UINT
    if library.SendInput(len(steps), inputs, ctypes.sizeof(Input)) != len(steps) and problem:
        raise RuntimeError(problem)
