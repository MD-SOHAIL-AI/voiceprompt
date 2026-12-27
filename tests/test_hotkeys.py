from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

from voiceprompt import keys
from voiceprompt.hotkeys import OWN_INPUT, KeyCapture, PushToTalkHotkey

CODE = {**keys.KEYS, **keys.SIDED}


def event(name, *, injected=False, scan=0, extra=0):
    return SimpleNamespace(vkCode=CODE[name], flags=0x10 if injected else 0, scanCode=scan, dwExtraInfo=extra)


class Keyboard:
    """Keys that Windows believes are down. A swallowed key never gets that far."""

    def __init__(self):
        self.held = set()

    def is_down(self, code):
        return code in self.held

    def press(self, hook, name, **details):
        taken = hook(True, event(name, **details))
        if not taken:
            self.held.add(CODE[name])
        return taken

    def release(self, hook, name, **details):
        taken = hook(False, event(name, **details))
        if not taken:
            self.held.discard(CODE[name])
        return taken


class NameTests(unittest.TestCase):
    def test_every_older_choice_still_works(self):
        for name, text in (("right_ctrl", "Right Ctrl"), ("left_ctrl", "Left Ctrl"), ("right_alt", "Right Alt"),
                           ("left_alt", "Left Alt"), ("f8", "F8"), ("f9", "F9")):
            keys.parse(name)
            self.assertEqual((keys.label(name), keys.refusal(name)), (text, ""))

    def test_names_have_one_spelling(self):
        for name in ("ctrl+shift+space", "ctrl+win", "alt+backquote", "ctrl+alt+shift+win+f13", "caps_lock"):
            keys.parse(name)
        for name in ("", "ctrl", "shift+ctrl+space", "ctrl+ctrl+a", "a+b", "ctrl+a+b", "right_ctrl+a", "space+ctrl", "volume", None, 5):
            with self.assertRaises(ValueError):
                keys.parse(name)

    def test_held_keys_get_a_name(self):
        self.assertEqual(keys.compose([CODE["right_ctrl"]]), "right_ctrl")
        self.assertEqual(keys.compose([CODE["left_win"], CODE["right_ctrl"]]), "ctrl+win")
        self.assertEqual(keys.compose([CODE["left_shift"], CODE["left_ctrl"]], CODE["space"]), "ctrl+shift+space")
        self.assertEqual(keys.compose([], 0xAD), "")

    def test_keys_that_break_typing_or_windows_are_refused(self):
        for name in ("a", "7", "space", "enter", "shift+a", "comma", "numpad_5", "left_shift", "esc", "ctrl+shift+esc", "alt+tab", "alt+f4", "win+l", "nothing"):
            self.assertTrue(keys.refusal(name), name)
        for name in ("ctrl+a", "f8", "caps_lock", "ctrl+win", "shift+f8", "pause", "alt+space"):
            self.assertEqual(keys.refusal(name), "", name)

    def test_the_price_of_a_shortcut_is_named(self):
        for name in ("ctrl+c", "win+e", "home", "print_screen", "left_alt", "ctrl+shift", "f5"):
            self.assertTrue(keys.warning(name), name)
        for name in ("right_ctrl", "f8", "ctrl+shift+space", "ctrl+win", "caps_lock", "ctrl+alt+z"):
            self.assertEqual(keys.warning(name), "", name)


class HotkeyTests(unittest.TestCase):
    def hotkey(self, name, **options):
        self.keyboard = Keyboard()
        self.key = PushToTalkHotkey(name, Mock(), Mock(), is_down=self.keyboard.is_down, **options)
        return self.key

    def press(self, name, **details):
        return self.keyboard.press(self.key._takes, name, **details)

    def release(self, name, **details):
        return self.keyboard.release(self.key._takes, name, **details)

    def events(self):
        found = []
        while not self.key._events.empty():
            action = self.key._events.get_nowait()[0]
            found.append(action if isinstance(action, str) else "shortcut")
        return found

    def test_one_modifier_works_as_before_and_reaches_other_apps(self):
        self.hotkey("right_ctrl")
        self.assertFalse(self.press("left_ctrl"))
        self.assertFalse(self.press("right_ctrl"))
        self.assertFalse(self.press("right_ctrl"))
        self.assertTrue(self.key.pressed)
        self.assertFalse(self.release("right_ctrl"))
        self.assertEqual(self.events(), ["press", "release"])

    def test_a_combination_needs_exactly_its_keys_and_stays_out_of_other_apps(self):
        self.hotkey("ctrl+shift+space")
        self.assertFalse(self.press("space"))
        self.release("space")
        self.press("right_ctrl")
        self.assertFalse(self.press("space"))
        self.release("space")
        self.press("left_shift")
        self.assertTrue(self.press("space"))
        self.assertTrue(self.press("space"))  # A held key repeats.
        self.assertTrue(self.release("space"))
        self.press("left_alt")
        self.assertFalse(self.press("space"))
        self.assertEqual(self.events(), ["press", "release"])

    def test_letting_go_of_any_key_ends_it(self):
        self.hotkey("ctrl+space")
        self.press("left_ctrl")
        self.press("space")
        self.release("left_ctrl")
        self.assertFalse(self.key.pressed)
        self.assertTrue(self.press("space"))  # Still held, and never typed.
        self.assertTrue(self.release("space"))
        self.assertEqual(self.events(), ["press", "release"])

    def test_either_side_holds_a_combination(self):
        self.hotkey("ctrl+win")
        self.press("left_ctrl")
        self.press("right_ctrl")
        self.assertFalse(self.press("left_win"))
        self.release("left_ctrl")
        self.assertTrue(self.key.pressed)
        self.release("right_ctrl")
        self.assertFalse(self.key.pressed)
        self.assertEqual(self.events(), ["press", "release"])

    def test_a_menu_key_is_kept_quiet(self):
        for name, quiet in (("left_alt", True), ("ctrl+win", True), ("ctrl+space", False)):
            self.hotkey(name)
            for part in {"left_alt": ("left_alt",), "ctrl+win": ("left_ctrl", "left_win"), "ctrl+space": ("left_ctrl", "space")}[name]:
                self.press(part)
            self.assertEqual(self.key._events.get_nowait(), ("press", quiet))

    def test_shortcuts_run_once_and_do_not_dictate(self):
        undo, again = Mock(), Mock()
        self.hotkey("right_ctrl", shortcuts={"ctrl+alt+z": undo, "f9": again, "": Mock()})
        self.press("left_ctrl"), self.press("left_alt")
        self.assertTrue(self.press("z"))
        self.assertTrue(self.press("z"))
        self.assertTrue(self.release("z"))
        self.release("left_alt"), self.release("left_ctrl")
        self.assertFalse(self.press("z"))
        self.assertTrue(self.press("f9"))
        self.assertEqual([self.key._events.get_nowait()[0] for _ in range(2)], [undo, again])
        self.assertTrue(self.key._events.empty())
        self.assertFalse(self.key.pressed)

    def test_a_release_that_windows_hid_does_not_block_the_next_press(self):
        self.hotkey("f8")
        with patch("voiceprompt.hotkeys.time.monotonic", side_effect=lambda: self.now):
            self.now = 100.0
            self.press("f8")
            self.now = 110.0  # The lock screen took the release.
            self.assertTrue(self.press("f8"))
        self.assertEqual(self.events(), ["press", "release", "press"])
        self.assertTrue(self.key._release_was_lost(lambda: False))
        self.assertFalse(self.key._release_was_lost(lambda: True))
        self.hotkey("ctrl+space")
        self.press("left_ctrl"), self.press("space")
        self.assertFalse(self.key._release_was_lost(lambda: True))
        self.keyboard.held.clear()
        self.assertTrue(self.key._release_was_lost(lambda: True))

    def test_only_changes_to_other_apps_count_as_typing(self):
        self.hotkey("f8", shortcuts={"ctrl+alt+z": Mock()})
        self.press("f8"), self.release("f8"), self.press("left_shift"), self.release("left_shift")
        self.press("v", injected=True, extra=OWN_INPUT)
        self.assertEqual(self.key.touched, 0)
        self.press("a")
        self.assertEqual(self.key.touched, 1)
        self.press("b", injected=True)  # A text expander.
        self.assertEqual(self.key.touched, 2)

    def test_the_invented_ctrl_of_altgr_is_ignored(self):
        self.hotkey("left_ctrl")
        self.press("left_ctrl", scan=0x21D)
        self.assertEqual(self.events(), [])


class CaptureTests(unittest.TestCase):
    def setUp(self):
        self.front = True
        self.listener = Mock()
        started = patch("voiceprompt.hotkeys._listener", return_value=self.listener)
        started.start()
        self.addCleanup(started.stop)
        self.capture = KeyCapture(in_front=lambda: self.front)
        self.addCleanup(self.capture.stop)
        self.capture.start()

    def press(self, *names, **details):
        return [self.capture.takes(True, event(name, **details)) for name in names]

    def release(self, *names):
        return [self.capture.takes(False, event(name)) for name in names]

    def test_a_combination_is_stored_once_every_key_is_up(self):
        self.assertEqual(self.press("left_ctrl", "left_shift"), [True, True])
        self.assertEqual(self.capture.public()["keys"], "ctrl+shift")
        self.press("space", "space")
        self.assertEqual((self.capture.state, self.capture.keys), ("listening", "ctrl+shift+space"))
        self.assertEqual(self.release("left_ctrl", "left_shift"), [True, True])
        self.assertEqual(self.capture.state, "listening")
        self.assertEqual(self.release("space"), [True])
        self.assertEqual((self.capture.state, self.capture.value), ("done", "ctrl+shift+space"))
        self.listener.stop.assert_called_once()
        self.assertEqual(self.press("a"), [False])

    def test_a_modifier_that_was_held_before_it_listened_counts(self):
        self.capture._is_down = lambda code: code == 0xA2
        self.press("k")
        self.assertEqual(self.capture.value, "ctrl+k")
        self.release("k")
        self.assertEqual(self.capture.state, "done")

    def test_modifiers_alone_are_stored_on_release(self):
        self.press("right_ctrl")
        self.assertEqual(self.capture.state, "listening")
        self.release("right_ctrl")
        self.assertEqual((self.capture.state, self.capture.value), ("done", "right_ctrl"))
        self.capture.start()
        self.press("left_ctrl", "left_win")
        self.release("left_win", "left_ctrl")
        self.assertEqual((self.capture.state, self.capture.value), ("done", "ctrl+win"))

    def test_a_refused_key_explains_itself_and_waits_for_another(self):
        self.press("a"), self.release("a")
        self.assertEqual(self.capture.state, "listening")
        self.assertIn("typing", self.capture.problem)
        self.press("f8"), self.release("f8")
        self.assertEqual((self.capture.value, self.capture.problem), ("f8", ""))

    def test_the_place_can_refuse_a_key(self):
        self.capture.start(lambda name: "Taken." if name == "f8" else "")
        self.press("f8"), self.release("f8")
        self.assertEqual((self.capture.state, self.capture.problem), ("listening", "Taken."))

    def test_escape_and_leaving_the_window_give_the_keyboard_back(self):
        self.assertEqual(self.press("esc"), [True])
        self.release("esc")
        self.assertEqual((self.capture.state, self.capture.value), ("cancelled", ""))
        self.capture.start()
        self.front = False
        self.assertEqual(self.press("a"), [False])
        self.assertEqual(self.capture.state, "cancelled")
        self.capture.stop()
        self.assertIsNone(self.capture.public())

    def test_keys_from_other_programs_are_not_captured(self):
        self.assertEqual(self.press("f8", injected=True), [False])
        self.assertEqual(self.capture.value, "")


if __name__ == "__main__":
    unittest.main()
