import unittest
from types import SimpleNamespace

from voiceprompt.windows import describe_application
from voiceprompt.writing import APP_KINDS, apply_style, load_snippets, load_styles, shape, validate_snippets, validate_styles


def settings(snippets=None, language="en", **styles):
    return SimpleNamespace(snippets=snippets or {}, spoken_language=language, writing_styles={**dict.fromkeys(APP_KINDS, "as_said"), **styles})


class WritingTests(unittest.TestCase):
    def test_nothing_changes_until_it_is_asked_for(self):
        for kind in APP_KINDS:
            shaped = shape("i said this. Exactly this.", settings(), kind=kind, app="Slack")
            self.assertEqual((shaped.text, shaped.spoken, shaped.changed_by), ("i said this. Exactly this.", "", ""))

    def test_a_shortcut_types_its_text_and_keeps_what_was_said(self):
        shaped = shape("My  GitHub.", settings({"my github": "https://github.com/me\nThanks."}, chat="relaxed"), kind="chat")
        self.assertEqual(shaped.text, "https://github.com/me\nThanks.")
        self.assertEqual(shaped.spoken, "My  GitHub.")
        self.assertIn("my github", shaped.changed_by)

    def test_a_shortcut_inside_a_sentence_is_ordinary_text(self):
        said = "Look at my github for the code."
        self.assertEqual(shape(said, settings({"my github": "x"})).text, said)
        self.assertEqual(shape("", settings({"my github": "x"})).text, "")

    def test_styles_change_only_what_they_promise(self):
        for style, said, written in (
            ("relaxed", "See you at ten.", "See you at ten"),
            ("relaxed", "Really?", "Really?"),
            ("relaxed", "Wait...", "Wait..."),
            ("relaxed", "First. Second.", "First. Second"),
            ("relaxed", "At 5 p.m.", "At 5 p.m."),
            ("one_line", "git commit\n\nand push.", "git commit and push"),
            ("polished", "i think it works. it's fast, and i'm sure", "I think it works. It's fast, and I'm sure."),
            ("polished", "is it done? yes", "Is it done? Yes."),
            ("polished", "use i.e. or version 2.i here", "Use i.e. or version 2.i here."),
            ("polished", "first line\n\nsecond line", "First line.\n\nSecond line."),
            ("as_said", "anything.", "anything."),
        ):
            with self.subTest(style=style, said=said):
                self.assertEqual(apply_style(said, style), written)
                self.assertEqual(apply_style(written, style), written)

    def test_a_style_is_named_with_its_app(self):
        shaped = shape("On my way.", settings(chat="relaxed"), kind="chat", app="WhatsApp")
        self.assertEqual((shaped.text, shaped.changed_by, shaped.spoken), ("On my way", "Relaxed for WhatsApp", "On my way."))
        self.assertEqual(shape("On my way", settings(chat="relaxed"), kind="chat").changed_by, "")

    def test_other_languages_keep_their_small_i(self):
        self.assertEqual(shape("to i ovo", settings(language="hr", email="polished"), kind="email").text, "To i ovo.")

    def test_saved_settings_are_checked(self):
        for bad in ([], {"": "x"}, {"...": "x"}, {"a": " "}, {"a" * 81: "x"}, {"a": "x" * 4001}, {str(n): "x" for n in range(101)}):
            with self.assertRaises(ValueError):
                validate_snippets(bad)
        for bad in ({}, {"code": "as_said"}, {**dict.fromkeys(APP_KINDS, "as_said"), "code": "loud"}):
            with self.assertRaises(ValueError):
                validate_styles(bad)
        self.assertEqual(load_snippets({"ok": "yes", "": "no", "bad": 3}), {"ok": "yes"})
        self.assertEqual(load_snippets(None), {})
        self.assertEqual(load_styles({"chat": "relaxed", "email": 9, "x": "y"}), {"code": "as_said", "chat": "relaxed", "email": "as_said", "other": "as_said"})


class ApplicationNameTests(unittest.TestCase):
    def test_programs_and_sites(self):
        for program, title, name, kind in (
            (r"C:\Users\me\AppData\Local\Programs\Microsoft VS Code\Code.exe", "main.py - app - Visual Studio Code", "VS Code", "code"),
            (r"C:\Program Files\WindowsApps\WhatsApp.exe", "WhatsApp", "WhatsApp", "chat"),
            (r"C:\Windows\System32\ApplicationFrameHost.exe", "WhatsApp", "WhatsApp", "chat"),
            (r"C:\Program Files\Google\Chrome\Application\chrome.exe", "Inbox (3) - me@example.com - Gmail - Google Chrome", "Gmail", "email"),
            (r"C:\x\chrome.exe", "(2) WhatsApp - Google Chrome", "WhatsApp", "chat"),
            (r"C:\x\chrome.exe", "Bank statement - Google Chrome", "Chrome", "other"),
            (r"C:\x\msedge.exe", "", "Edge", "other"),
            (r"C:\x\my_tool-2.exe", "secret title", "My tool 2", "other"),
            ("", "", "", "other"),
        ):
            with self.subTest(program=program, title=title):
                self.assertEqual(describe_application(program, title), {"name": name, "kind": kind})


if __name__ == "__main__":
    unittest.main()
