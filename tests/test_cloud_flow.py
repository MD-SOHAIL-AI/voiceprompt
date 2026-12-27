"""Prompt mode, editing by voice and cloud speech in the whole app, without the internet."""
from __future__ import annotations

from dataclasses import replace
import json
import os
import time
import unittest
from unittest.mock import MagicMock, patch

from tests import test_application
from voiceprompt.cloud import CloudError
from voiceprompt.desktop_sidecar import DesktopService
from voiceprompt.session import DictationSession


class CloudFlowTests(unittest.TestCase):
    close_app = test_application.ApplicationTests.close_app
    wait_idle = test_application.ApplicationTests.wait_idle

    def setUp(self):
        test_application.ApplicationTests.setUp(self)
        self.keys = {"gemini": "a-gemini-key"}
        for name, value in (("read", lambda name: self.keys.get(name, "")), ("save", self.keys.__setitem__), ("remove", lambda name: self.keys.pop(name, None))):
            p = patch(f"voiceprompt.vault.{name}", side_effect=value)
            p.start()
            self.addCleanup(p.stop)
        self.app.settings = replace(self.app.settings, prompt_mode=True, cloud_agreed={"prompts": True, "groq": True})

    def speak(self, press, words, **answer):
        """Press the key, say the words, and let Gemini answer."""
        def run(session, *_, **__):
            session.request_release()
            return words, 2.0
        with patch.object(DictationSession, "run", run), patch("voiceprompt.main.prompts.improve", **answer) as improve, \
                patch("voiceprompt.main.prompts.edit", **answer) as edit:
            press()
            deadline = time.monotonic() + 3
            while (self.app._working or self.app._selecting) and time.monotonic() < deadline:
                time.sleep(.01)
        self.assertFalse(self.app._working)
        return improve.call_count + edit.call_count

    def pasted(self):
        return [call.args[0] for call in self.app.injector.inject.call_args_list]

    def test_a_prompt_is_pasted_and_the_words_stay_in_history(self):
        self.assertEqual(self.speak(self.app._prompt_pressed, "um make a login page", return_value="Build a login page."), 1)
        self.assertEqual(self.pasted(), ["Build a login page."])
        self.assertEqual([item.text for item in self.app.history.load()], ["Build a login page.", "um make a login page"])
        self.assertEqual((self.app.spoken_text, self.app.changed_by), ("um make a login page", "Prompt mode"))
        self.assertEqual(self.app.stats.last["words"], 5)

    def test_ordinary_dictation_never_reaches_gemini(self):
        self.assertEqual(self.speak(self.app.start_recording, "hello there", side_effect=AssertionError), 0)
        self.assertEqual(self.pasted(), ["hello there"])

    def test_without_an_answer_the_own_words_are_pasted(self):
        self.speak(self.app._prompt_pressed, "make a login page", side_effect=CloudError("offline", "Gemini could not be reached."))
        self.assertEqual(self.pasted(), ["make a login page"])
        self.assertIn("Your own words were used.", self.app.command.message)

    def test_an_edit_replaces_only_what_was_selected(self):
        self.app.injector.copy_selection.return_value = "a long sentence"
        with patch("voiceprompt.main.window_application", return_value={"name": "Notepad", "kind": "other"}):
            self.speak(self.app._edit_pressed, "make this shorter", return_value="short")
            self.assertEqual(self.pasted(), ["short"])
            self.speak(self.app._edit_pressed, "make this shorter", side_effect=CloudError("busy", "Gemini took too long."))
        self.assertEqual(self.pasted(), ["short"])
        self.assertIn("Your text was not changed.", self.app.command.message)

    def test_an_edit_needs_a_selection_and_never_touches_a_terminal(self):
        with patch("voiceprompt.main.window_application", return_value={"name": "VS Code", "kind": "code"}):
            for copied in ("", "  ", "a whole line\n"):
                self.app.command = None
                self.app.injector.copy_selection.return_value = copied
                self.assertEqual(self.speak(self.app._edit_pressed, "shorter"), 0)
                self.assertIn("Select some text first", self.app.command.message)
        self.app.injector.copy_selection.reset_mock()
        with patch("voiceprompt.main.is_terminal", return_value=True):
            self.app._edit_pressed()
        self.app.injector.copy_selection.assert_not_called()
        self.assertEqual(self.pasted(), [])

    def test_the_second_press_finishes(self):
        self.app._session = session = DictationSession(1, purpose="prompt")
        self.app._prompt_pressed()
        self.assertTrue(session.release.is_set())
        self.app._session = session = DictationSession(2, purpose="prompt")
        self.app._hotkey_pressed()  # The recording key finishes it as well.
        self.assertTrue(session.release.is_set())
        self.app._session = None

    def test_without_a_key_nothing_starts(self):
        self.keys.clear()
        self.app._prompt_pressed()
        self.assertIsNone(self.app._session)
        self.assertIn("Gemini key", self.app.command.message)

    def test_a_key_is_saved_and_never_shown_again(self):
        service = DesktopService(self.app, MagicMock())
        with patch("voiceprompt.main.check_key", return_value=True):
            service.dispatch("cloud.key.save", {"provider": "groq", "key": "a-secret-groq-key"})
            deadline = time.monotonic() + 2
            while self.app.key_check["state"] == "checking" and time.monotonic() < deadline:
                time.sleep(.01)
        self.assertEqual(self.app.key_check["state"], "good")
        self.app.settings = replace(self.app.settings, speech_source="cloud", cloud_provider="groq")
        runtime = service.runtime()
        self.assertEqual(runtime["cloud"]["name"], "Groq")
        shown = json.dumps([service.dispatch("cloud.status", {}), runtime["cloud"], runtime["keyCheck"]])
        self.assertIn('"hasKey": true', shown)
        for secret in self.keys.values():
            self.assertNotIn(secret, shown)
        service.dispatch("cloud.key.remove", {"provider": "groq"})
        self.assertNotIn("groq", self.keys)
        with self.assertRaises(ValueError):
            service.dispatch("cloud.key.save", {"provider": "nobody", "key": "a-secret-groq-key"})

    def test_choosing_the_cloud_needs_no_local_model(self):
        self.keys["groq"] = "a-secret-groq-key"
        settings = replace(self.app.settings, speech_source="cloud", cloud_provider="groq", selected_model_id="none", onboarding_completed=True)
        with patch.dict("os.environ"):
            os.environ.pop("VOICEPROMPT_ACCEPTANCE_DIR", None)
            self.app.update_settings(settings)
            self.wait_idle()
        self.assertEqual(self.app.transcriber.backend_name, "cloud:groq")
        self.assertTrue(self.app._ready, self.app.last_error)
        self.assertIsNone(self.app._local_backup())
        self.app.settings.selected_model_id = "nemotron-q8"

        def installed(settings, **_):
            settings.model_directory = "somewhere"
            return settings
        self.app.models.runtime_settings.side_effect = installed
        self.assertIs(self.app._local_backup(), self.backend)
        self.app.settings.cloud_language = "ta"
        self.assertIsNone(self.app._local_backup())  # Nemotron only knows English.


if __name__ == "__main__":
    unittest.main()
