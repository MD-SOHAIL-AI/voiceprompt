from __future__ import annotations

import tempfile
import unittest
from datetime import date
from pathlib import Path
from types import SimpleNamespace

from voiceprompt.cleanup import clean_transcript, remove_fillers, spoken_breaks
from voiceprompt.replacements import apply_replacements
from voiceprompt.usage import DailyUsage


class ReplacementTests(unittest.TestCase):
    def test_backslashes_and_group_references_are_plain_text(self):
        for target in (r"C:\new\1", r"\d+", r"\g<0>"):
            self.assertEqual(apply_replacements("open my folder now", {"my folder": target}), f"open {target} now")

    def test_terms_that_end_in_symbols_match(self):
        self.assertEqual(apply_replacements("i write c++ and .net", {"c++": "C++", ".net": ".NET"}), "i write C++ and .NET")

    def test_words_inside_other_words_stay(self):
        self.assertEqual(apply_replacements("the cats concatenate", {"cat": "dog"}), "the cats concatenate")

    def test_spacing_and_case_from_the_recogniser_do_not_matter(self):
        self.assertEqual(apply_replacements("ask Chat  G P t", {"chat g p t": "ChatGPT"}), "ask ChatGPT")

    def test_blank_entries_change_nothing(self):
        self.assertEqual(apply_replacements(" hello ", {"  ": "x"}), "hello")


class CleanupTests(unittest.TestCase):
    def test_hesitations_leave_a_clean_sentence(self):
        for spoken, written in (
            ("Um, I think, uh, we should go.", "I think we should go."),
            ("So, um, I think so. Uh, let me check. Hmm.", "So I think so. Let me check."),
            ("Yes. Um, uh, okay", "Yes. Okay"),
            ("Is it, um? Yes uh the end", "Is it? Yes the end"),
            ("um", ""),
        ):
            with self.subTest(spoken=spoken):
                self.assertEqual(remove_fillers(spoken), written)

    def test_real_words_survive(self):
        for text in ("The umbrella hums.", "uh-huh, sure", "No fillers here", "Hers and err"):
            self.assertEqual(remove_fillers(text), text)

    def test_spoken_breaks(self):
        self.assertEqual(spoken_breaks("Dear sir. New line. I am here, new paragraph, thanks"), "Dear sir.\nI am here\n\nThanks")
        self.assertEqual(spoken_breaks("a newline here"), "a\nHere")
        self.assertEqual(spoken_breaks("plain text"), "plain text")

    def test_nothing_changes_unless_asked(self):
        settings = SimpleNamespace(remove_fillers=False, spoken_line_breaks=False, language="en", replacements={})
        self.assertEqual(clean_transcript("Um, new line please", settings), "Um, new line please")

    def test_um_is_a_word_in_other_languages(self):
        settings = SimpleNamespace(remove_fillers=True, spoken_line_breaks=False, language="de", replacements={})
        self.assertEqual(clean_transcript("Es geht um das Haus", settings), "Es geht um das Haus")

    def test_the_dictionary_has_the_last_word(self):
        settings = SimpleNamespace(remove_fillers=True, spoken_line_breaks=True, language="en", replacements={"g mini": "Gemini"})
        self.assertEqual(clean_transcript("Um, ask g mini new line now", settings), "Ask Gemini\nNow")


class UsageTests(unittest.TestCase):
    def test_totals_survive_a_restart_and_reset_the_next_day(self):
        with tempfile.TemporaryDirectory() as directory:
            path, today = Path(directory) / "usage.json", date(2026, 12, 26)
            usage = DailyUsage(path, today=lambda: today)
            usage.add("three little words", 2.5)
            usage.add("two more", 1.5)
            again = DailyUsage(path, today=lambda: today)
            self.assertEqual(again.snapshot(), {"words": 5, "recordings": 2, "seconds": 4.0})
            self.assertNotIn("little", path.read_text())
            today = date(2026, 12, 27)
            self.assertEqual(again.snapshot(), {"words": 0, "recordings": 0, "seconds": 0.0})

    def test_a_damaged_file_starts_again(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "usage.json"
            for damage in ("{", "[]", '{"date": 4}'):
                path.write_text(damage)
                self.assertEqual(DailyUsage(path).snapshot()["words"], 0)


if __name__ == "__main__":
    unittest.main()
