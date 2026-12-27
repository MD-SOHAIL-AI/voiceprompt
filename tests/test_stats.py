from datetime import date, datetime, timedelta
import json
from pathlib import Path
import tempfile
from types import SimpleNamespace
import unittest

from voiceprompt.stats import REWARDS, Stats, saved_seconds, streaks


class StreakTests(unittest.TestCase):
    today = date(2026, 12, 27)

    def run_of(self, *ago):
        return streaks({self.today - timedelta(days=step) for step in ago}, self.today)

    def test_two_days_off_in_a_week_are_rest(self):
        self.assertEqual(self.run_of(0, 1, 2)["current"], 3)
        self.assertEqual(self.run_of(0, 1, 9)["runs"], [["2026-12-26", "2026-12-27", 2]])
        self.assertEqual(self.run_of(0, 1, 4, 5)["current"], 4)
        self.assertEqual(self.run_of(0, 1, 5, 6)["current"], 2)  # Three days off.
        self.assertEqual(self.run_of(0, 2, 4, 6)["current"], 1)  # Three days off in seven.

    def test_an_open_day_never_counts_as_missed(self):
        self.assertEqual(self.run_of(1, 2)["current"], 2)
        self.assertEqual(self.run_of(3, 4)["current"], 2)
        self.assertEqual(self.run_of(4, 5)["current"], 0)
        self.assertEqual(self.run_of(4, 5)["best"], 2)
        self.assertEqual(self.run_of(1, 2)["today"], False)

    def test_rest_days_left_are_counted(self):
        self.assertEqual(self.run_of(0, 1, 2, 3)["restsLeft"], 2)
        self.assertEqual(self.run_of(0, 2, 3)["restsLeft"], 1)
        self.assertEqual(self.run_of()["restsLeft"], 2)

    def test_a_long_run_with_weekends_off_never_breaks(self):
        monday = date(2026, 1, 5)
        days = {monday + timedelta(days=step) for step in range(350) if step % 7 < 5}
        self.assertEqual(streaks(days, monday + timedelta(days=349))["best"], len(days))


class StatsTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.path = Path(directory.name) / "days.json"
        self.at = datetime(2026, 12, 27, 9, 30)
        self.stats = self.open()

    def open(self):
        return Stats(self.path, now=lambda: self.at)

    def test_a_day_adds_up_and_survives_a_restart(self):
        self.stats.add("one two three", 2.0, "Slack")
        self.stats.add("four five", 1.0, "VS Code")
        self.stats.add("   ", 9.0)
        again = self.open()
        self.assertEqual({**again.snapshot()}, {"words": 5, "recordings": 2, "seconds": 3.0, "streak": 1, "streakToday": True})
        day = again.summary()["days"][0]
        self.assertEqual((day["hours"][9], day["app"], day["date"]), (5, "Slack", "2026-12-27"))
        self.at += timedelta(days=1)
        self.assertEqual(again.snapshot()["words"], 0)
        self.assertEqual(again.snapshot()["streak"], 1)
        self.assertNotIn("one", self.path.read_text())

    def test_the_first_record_starts_from_what_was_already_there(self):
        self.path.with_name("usage.json").write_text(json.dumps({"date": "2026-12-27", "words": 90, "recordings": 4, "seconds": 30.5}))
        history = [SimpleNamespace(created_at=when, text=text, duration_seconds=2.0, app="") for when, text in (
            ("2026-12-27T03:00:00+00:00", "a b"), ("2026-12-20T03:00:00+00:00", "a b c"), ("broken", "x"))]
        self.stats.load(history)
        days = {day["date"]: day["words"] for day in self.stats.summary()["days"]}
        self.assertEqual(days, {"2026-12-20": 3, "2026-12-27": 90})
        self.open().load([])  # Only once.
        self.assertEqual(len(self.open().summary()["days"]), 2)

    def test_a_damaged_record_never_stops_dictation(self):
        for text in ("", "[]", '{"days": 5}', '{"days": {"yesterday": {}}}', '{"days": {"2026-12-26": {"words": "many", "hours": [1], "use": 3}}}'):
            self.path.write_text(text)
            stats = self.open()
            stats.add("still works", 1.0)
            self.assertEqual(stats.snapshot()["words"], 2)

    def test_saved_time_is_measured_against_typing(self):
        self.assertEqual(saved_seconds(40, 15), 45)
        self.assertEqual(saved_seconds(1, 30), 0)
        self.stats.add(" ".join(["word"] * 40), 15)
        self.assertEqual(self.stats.last["saved"], 45)

    def test_good_moments_come_once(self):
        kinds = []
        for day in range(4):
            for _ in range(2):
                self.stats.add(" ".join(["word"] * (40 + 20 * day)), 5)
                kinds.append(self.stats.moment and self.stats.moment["kind"])
            self.at += timedelta(days=1)
        self.assertEqual(kinds, [None, None, None, None, "theme", None, None, "day"])
        self.stats.add(" ".join(["word"] * 900), 60)
        self.assertEqual(self.stats.moment["title"], "1,000 words spoken")
        self.stats.add("short", 1)
        self.assertIsNone(self.stats.moment)

    def test_each_provider_keeps_its_own_units(self):
        self.stats.used("gemini", tokens=120, requests=1)
        self.at += timedelta(days=1)
        self.stats.used("gemini", tokens=30, requests=1)
        self.stats.used("groq", seconds=12.5, requests=1)
        use = self.stats.summary()["use"]
        self.assertEqual(use["gemini"]["today"], {"requests": 1, "tokens": 30, "seconds": 0})
        self.assertEqual(use["gemini"]["all"]["tokens"], 150)
        self.assertEqual(use["groq"]["week"]["seconds"], 12.5)
        self.at += timedelta(days=1, hours=1)
        self.stats.clear()  # The last two days still count towards a limit.
        self.assertEqual(self.open().usage("gemini")["tokens"], 30)

    def test_last_week_is_told_once_it_is_over(self):
        self.at = datetime(2026, 12, 16, 9)
        self.stats.add("one two three four", 1, "Slack")
        self.assertIsNone(self.stats.summary()["recap"])
        self.at = datetime(2026, 12, 22, 9)
        recap = self.stats.summary()["recap"]
        self.assertEqual((recap["monday"], recap["total"], recap["days"], recap["app"]), ("2026-12-14", 4, 1, "Slack"))
        self.assertEqual(recap["words"], [0, 0, 4, 0, 0, 0, 0])

    def test_the_interface_shows_the_same_goals(self):
        import re
        themes = (Path(__file__).resolve().parents[1] / "desktop/src/themes.ts").read_text(encoding="utf-8")
        shown = re.findall(r'^  (\w+): \{(?:(?!^  \},).)*?earned: \{ kind: "(\w+)", goal: ([\d_]+) \}', themes, re.MULTILINE | re.DOTALL)
        self.assertEqual({(name, kind, int(goal)) for name, kind, goal in shown}, set(REWARDS))

    def test_themes_are_earned_once_and_kept(self):
        self.stats.add("word " * 2500, 900)
        self.assertEqual((self.stats.moment["kind"], self.stats.moment["theme"]), ("theme", "prism"))
        self.stats.add("word " * 10, 4)
        self.assertNotEqual((self.stats.moment or {}).get("theme"), "prism")
        self.stats.clear()
        again = self.open()
        self.assertTrue(next(reward for reward in again.rewards() if reward["theme"] == "prism")["won"])
        self.assertFalse(next(reward for reward in again.rewards() if reward["theme"] == "umbra")["won"])


if __name__ == "__main__":
    unittest.main()
