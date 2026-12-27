"""Names and rules for keyboard shortcuts. No Windows calls and no imports from the app.

A shortcut is written as "right_ctrl", "f8", "ctrl+shift+space" or "ctrl+win". A
modifier on its own keeps its side. In a combination either side works.
"""
from __future__ import annotations

from dataclasses import dataclass

DEFAULT = "right_ctrl"
ESCAPE = 0x1B
# In the order people read them. Values are left and right virtual keys.
MODIFIERS = {"ctrl": (0xA2, 0xA3), "alt": (0xA4, 0xA5), "shift": (0xA0, 0xA1), "win": (0x5B, 0x5C)}
SIDED = {f"{side}_{name}": codes[index] for name, codes in MODIFIERS.items() for index, side in enumerate(("left", "right"))}
FAMILY = {code: name for name, codes in MODIFIERS.items() for code in codes}
KEYS = {
    **{chr(code + 32): code for code in range(0x41, 0x5B)},
    **{str(digit): 0x30 + digit for digit in range(10)},
    **{f"f{number}": 0x6F + number for number in range(1, 25)},
    **{f"numpad_{digit}": 0x60 + digit for digit in range(10)},
    "numpad_multiply": 0x6A, "numpad_plus": 0x6B, "numpad_minus": 0x6D, "numpad_decimal": 0x6E, "numpad_divide": 0x6F,
    "space": 0x20, "tab": 0x09, "enter": 0x0D, "backspace": 0x08, "caps_lock": 0x14, "esc": ESCAPE,
    "page_up": 0x21, "page_down": 0x22, "end": 0x23, "home": 0x24,
    "arrow_left": 0x25, "arrow_up": 0x26, "arrow_right": 0x27, "arrow_down": 0x28,
    "print_screen": 0x2C, "insert": 0x2D, "delete": 0x2E, "pause": 0x13, "scroll_lock": 0x91, "num_lock": 0x90, "menu": 0x5D,
    "semicolon": 0xBA, "equals": 0xBB, "comma": 0xBC, "minus": 0xBD, "period": 0xBE, "slash": 0xBF, "backquote": 0xC0,
    "left_bracket": 0xDB, "backslash": 0xDC, "right_bracket": 0xDD, "quote": 0xDE, "extra_backslash": 0xE2,
}
CODES = {code: name for name, code in KEYS.items()}
_SYMBOLS = {"semicolon": ";", "equals": "=", "comma": ",", "minus": "-", "period": ".", "slash": "/", "backquote": "`",
            "left_bracket": "[", "backslash": "\\", "right_bracket": "]", "quote": "'", "extra_backslash": "\\"}
_TYPING = (set("abcdefghijklmnopqrstuvwxyz0123456789") | set(_SYMBOLS) | {"space", "tab", "enter", "backspace"}
           | {name for name in KEYS if name.startswith("numpad_")})
_EDITING = {"page_up", "page_down", "home", "end", "arrow_left", "arrow_up", "arrow_right", "arrow_down", "insert", "delete"}
_RESERVED = {"alt+tab", "alt+shift+tab", "alt+f4", "win+l", "ctrl+alt+delete"}
_COMMON = set("acvxzysfnptwobiu") | {"tab", "enter", "backspace", "home", "end", "arrow_left", "arrow_right", "equals", "minus"}


@dataclass(frozen=True)
class Shortcut:
    name: str
    #: One group for each modifier. Any key of a group will do.
    modifiers: tuple[tuple[int, ...], ...]
    key: int | None

    @property
    def codes(self) -> frozenset[int]:
        return frozenset(code for group in self.modifiers for code in group) | ({self.key} if self.key is not None else set())

    @property
    def opens_menus(self) -> bool:
        """Alt and Win do something by themselves when nothing else was pressed."""
        return any(FAMILY[group[0]] in {"alt", "win"} for group in self.modifiers)


def parse(name: str) -> Shortcut:
    if not isinstance(name, str) or not name:
        raise ValueError("Choose a key.")
    if name in SIDED:
        return Shortcut(name, ((SIDED[name],),), None)
    parts = name.split("+")
    families = [part for part in parts if part in MODIFIERS]
    others = [part for part in parts if part not in MODIFIERS]
    order = [family for family in MODIFIERS if family in families]
    if families != order or len(others) > 1 or others and (others[0] not in KEYS or parts[-1] != others[0]):
        raise ValueError("Choose a supported key.")
    if not others and len(families) < 2:
        raise ValueError("Choose a supported key.")
    return Shortcut(name, tuple(MODIFIERS[family] for family in families), KEYS[others[0]] if others else None)


def compose(modifiers, key: int | None = None) -> str:
    """The name for keys that are held together. Empty when a key has no name here."""
    families = [family for family, codes in MODIFIERS.items() if any(code in modifiers for code in codes)]
    if key is not None:
        return "+".join([*families, CODES[key]]) if key in CODES else ""
    if len(families) == 1:
        return next((name for name, code in SIDED.items() if code in modifiers), "")
    return "+".join(families)


def label(name: str) -> str:
    def one(part):
        if part in _SYMBOLS:
            return _SYMBOLS[part]
        return part.replace("_", " ").title()
    return " + ".join(one(part) for part in name.split("+"))


def refusal(name: str) -> str:
    """Why a shortcut cannot be used, or an empty string."""
    try:
        parse(name)
    except ValueError:
        return "VoicePrompt can't use that key. Try another one."
    parts = name.split("+")
    key, held = parts[-1], set(parts[:-1])
    if key == "esc":
        return "Esc cancels a recording, so it can't start one."
    if name in _RESERVED:
        return f"Windows keeps {label(name)} for itself. Try another one."
    if name in {"left_shift", "right_shift"}:
        return "You need Shift for capital letters. Add another key to it."
    if key in _TYPING and not held & {"ctrl", "alt", "win"}:
        return f"You need {label(name)} for typing. Add Ctrl, Alt or Win to it."
    return ""


def warning(name: str) -> str:
    """What the person gives up with a shortcut that does work, or an empty string."""
    parts = name.split("+")
    key, held = parts[-1], set(parts[:-1])
    if name in {"left_ctrl", "left_alt", "left_win", "right_win"}:
        return f"{label(name)} is also part of other shortcuts, so they will start VoicePrompt too."
    if name in {"ctrl+shift", "alt+shift"}:
        return f"Windows can also switch the keyboard language with {label(name)}."
    if key not in KEYS:
        return ""
    if "win" in held:
        return f"Windows may use {label(name)} already. It won't while VoicePrompt runs."
    if held == {"ctrl"} and key in _COMMON or name == "alt+space":
        return f"Many apps use {label(name)}. They won't get it while VoicePrompt runs."
    if not held and key in _EDITING:
        return f"{label(name)} won't move or edit text while VoicePrompt runs."
    if key == "print_screen":
        return f"{label(name)} won't take screenshots while VoicePrompt runs."
    if name in {"f1", "f2", "f5", "f11", "f12"}:
        return f"Many apps use {label(name)}. They won't get it while VoicePrompt runs."
    return ""


#: Every setting that holds a shortcut, with what it does.
ROLES = {"hotkey": "recording", "repaste_hotkey": "pasting your last text", "undo_hotkey": "undoing a dictation",
         "prompt_hotkey": "Prompt mode", "edit_hotkey": "editing by voice"}


def objection(role: str, name: str, chosen: dict) -> str:
    """Why a shortcut does not fit one setting next to the others, or an empty string."""
    problem = refusal(name)
    if problem:
        return problem
    shortcut = parse(name)
    if role != "hotkey" and shortcut.key is None:
        return f"Add another key to {label(name)}, so that it can't happen by accident."
    for other, taken in chosen.items():
        if other == role or not taken:
            continue
        if taken == name:
            return f"{label(name)} is already your key for {ROLES[other]}."
        recording, action = (name, taken) if role == "hotkey" else (taken, name)
        if "hotkey" in {role, other} and _starts_with(parse(action), parse(recording)):
            return f"{label(action)} begins with your recording key, so it would start a recording."
    return ""


def _starts_with(action: Shortcut, recording: Shortcut) -> bool:
    """Whether holding the modifiers of an action already records.

    A key on the right leaves the left one free for other shortcuts.
    """
    return recording.key is None and not recording.name.startswith("right_") and all(
        any(set(group) <= set(held) for held in action.modifiers) for group in recording.modifiers)
