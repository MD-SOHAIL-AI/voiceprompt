import tempfile
import unittest
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from voiceprompt.commands import number, run_command
from voiceprompt.planner import PlannerService

ZONE = "Asia/Kolkata"
# A Wednesday, twenty past two in the afternoon.
NOW = datetime(2026, 12, 23, 14, 20, tzinfo=ZoneInfo(ZONE)).timestamp()


class CommandTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.planner = PlannerService(Path(directory.name) / "planner.sqlite3", now=lambda: NOW, monotonic=lambda: 5.0, network_enabled=False)
        self.addCleanup(self.planner.close)
        self.planner.update_preferences(timezone=ZONE)

    def say(self, text):
        return run_command(text, self.planner)

    def due(self, kind="task"):
        item = self.planner.store.all(kind)[0]
        return item.get("title"), item["due"] and datetime.fromtimestamp(item["due"], ZoneInfo(ZONE)).strftime("%a %H:%M")

    def test_numbers_as_people_say_them(self):
        for said, value in (("25", 25), ("twenty five", 25), ("twenty-five", 25), ("nineteen", 19), ("oh five", 5), ("ninety", 90)):
            self.assertEqual(number(said), value, said)

    def test_tasks_with_and_without_a_time(self):
        for said, title, due in (
            ("Add a task, send the report tomorrow at 5 pm.", "Send the report", "Thu 17:00"),
            ("Add a task to buy milk", "Buy milk", None),
            ("Remind me to call mum at 6:30 p.m.", "Call mum", "Wed 18:30"),
            ("Remind me to stretch in twenty minutes", "Stretch", "Wed 14:40"),
            ("Remind me tomorrow at 5 to pay the fee", "Pay the fee", "Thu 17:00"),
            ("Remind me in half an hour to check the oven", "Check the oven", "Wed 14:50"),
            ("Create a task called revise graphs on Saturday", "Revise graphs", "Sat 09:00"),
            ("New task: finish lab tonight", "Finish lab", "Wed 20:00"),
            ("Please add a task submit form by Friday", "Submit form", "Fri 09:00"),
            ("Add a task watch the match at 9", "Watch the match", "Wed 21:00"),
            ("Add a task, read chapter 5", "Read chapter 5", None),
            ("Add a task look at room 214", "Look at room 214", None),
        ):
            with self.subTest(said):
                outcome = self.say(said)
                self.assertEqual(outcome.kind, "task")
                self.assertEqual(self.due(), (title, due))
                outcome.undo()
                self.assertEqual(self.planner.store.all("task"), [])

    def test_alarms(self):
        for said, due, message in (
            ("Set an alarm for 7 30 am", "Thu 07:30", "Alarm set for tomorrow at 7:30 AM"),
            ("Set an alarm for 7.30 a.m.", "Thu 07:30", "Alarm set for tomorrow at 7:30 AM"),
            ("Set an alarm for 6", "Wed 18:00", "Alarm set for 6:00 PM"),
            ("Wake me up at six tomorrow morning", "Thu 06:00", "Alarm set for tomorrow at 6:00 AM"),
            ("Set an alarm for half past five in the morning", "Thu 05:30", "Alarm set for tomorrow at 5:30 AM"),
            ("Set an alarm for 6 am on weekdays", "Thu 06:00", "Alarm set for tomorrow at 6:00 AM, then every weekday"),
            ("Set an alarm in 45 minutes", "Wed 15:05", "Alarm set for 3:05 PM"),
            ("Set an alarm for 17:15", "Wed 17:15", "Alarm set for 5:15 PM"),
        ):
            with self.subTest(said):
                outcome = self.say(said)
                self.assertEqual(outcome.message, message)
                self.assertEqual(self.due("alarm")[1], due)
                outcome.undo()

    def test_timers(self):
        for said, seconds in (("Start a 25 minute timer.", 1500), ("Start a timer for an hour and a half", 5400),
                              ("Set a twenty five minute timer", 1500), ("Start a focus session", 1500),
                              ("Start a 2-hour focus session for the contest", 7200), ("Focus for 50 minutes on graphs", 3000),
                              ("Set a timer for 1 hour and 20 minutes", 4800)):
            with self.subTest(said):
                outcome = self.say(said)
                self.assertEqual(self.planner.store.get("timer", "active")["work"], seconds)
                outcome.undo()
                self.assertEqual(self.planner.store.get("timer", "active")["status"], "cancelled")

    def test_a_running_timer_is_never_replaced_by_voice(self):
        self.say("Start a 25 minute timer")
        session = self.planner.store.get("timer", "active")["session"]
        outcome = self.say("Start a 10 minute timer")
        self.assertIsNone(outcome.undo)
        self.assertEqual(self.planner.store.get("timer", "active")["session"], session)

    def test_timer_controls_and_their_undo(self):
        self.assertIsNone(self.say("Pause the timer").undo)
        self.say("Start a timer")
        outcome = self.say("Pause the timer.")
        self.assertEqual(self.planner.store.get("timer", "active")["status"], "paused")
        outcome.undo()
        self.assertEqual(self.planner.store.get("timer", "active")["status"], "running")
        self.assertIsNone(self.say("Stop the timer").undo)
        self.assertEqual(self.planner.store.get("timer", "active")["status"], "cancelled")

    def test_opening_places(self):
        self.assertEqual(self.say("Open history.").page, "History")
        self.assertEqual(self.say("Show me my tasks").page, "Tasks")
        self.assertEqual(run_command("open settings", None).page, "Settings")

    def test_a_time_that_has_passed_is_explained_and_adds_nothing(self):
        outcome = self.say("Remind me to eat today at 9 am")
        self.assertEqual((outcome.kind, outcome.undo), ("problem", None))
        self.assertEqual(self.planner.store.all("task"), [])

    def test_ordinary_sentences_stay_text(self):
        for said in ("", "I need to add a task to the board later", "The timer is broken", "Open the door please and come in",
                     "Set the table for six", "Start with the introduction", "Can you stop the timer from flickering",
                     "We should pause the project", "Remind me why we did this", "Show me the code for history",
                     "Add a task", "Set a timer for zero minutes", "Set an alarm for 99", "Let's start a session about graphs and trees"):
            with self.subTest(said):
                self.assertIsNone(self.say(said))
        self.assertEqual(self.planner.store.all("task") + self.planner.store.all("alarm"), [])


if __name__ == "__main__":
    unittest.main()
