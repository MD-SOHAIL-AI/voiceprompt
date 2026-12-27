from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from voiceprompt.config import Settings, load_settings, validate_settings


class ConfigMigrationTests(unittest.TestCase):
    def test_v7_model_choice_is_preserved_and_backed_up_for_library_migration(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'config.json'
            original = {'config_version': 7, 'backend': 'nemotron', 'nemotron_device': 'cpu'}
            path.write_text(json.dumps(original), encoding='utf-8')
            with patch('voiceprompt.config.config_path', return_value=path): settings = load_settings()
            self.assertEqual(settings.selected_model_id, 'nemotron-q8')
            self.assertEqual(settings.nemotron_device, 'cpu')
            self.assertEqual(json.loads(path.with_suffix('.v7.bak').read_text()), original)
    def test_sound_preference_defaults_on_and_preserves_false(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "config.json"
            with patch("voiceprompt.config.config_path", return_value=path):
                path.write_text('{}')
                self.assertTrue(load_settings().sound_feedback)
                path.write_text('{"sound_feedback": false}')
                self.assertFalse(load_settings().sound_feedback)

    def test_a_settings_file_from_0_8_gains_shortcuts_and_styles(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "config.json"
            with patch("voiceprompt.config.config_path", return_value=path):
                path.write_text(json.dumps({"config_version": 8, "hotkey": "f8"}))
                settings = load_settings()
                self.assertEqual((settings.hotkey, settings.snippets), ("f8", {}))
                self.assertEqual(set(settings.writing_styles.values()), {"as_said"})
                path.write_text(json.dumps({"config_version": 8, "snippets": {"hi": "Hello", "": 1}, "writing_styles": {"chat": "relaxed", "code": "loud"}}))
                settings = load_settings()
                self.assertEqual(settings.snippets, {"hi": "Hello"})
                self.assertEqual((settings.writing_styles["chat"], settings.writing_styles["code"]), ("relaxed", "as_said"))

    def test_a_deleted_dictionary_entry_stays_deleted(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "config.json"
            with patch("voiceprompt.config.config_path", return_value=path):
                path.write_text('{"config_version": 8, "replacements": {"my project": "MyProject"}}')
                self.assertEqual(load_settings().replacements, {"my project": "MyProject"})
                path.write_text('{"config_version": 7, "replacements": {}}')
                self.assertIn("g mini", load_settings().replacements)

    def test_migrates_model_and_removes_unsafe_replacements(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "config.json"
            path.write_text(
                json.dumps(
                    {
                        "model": "base.en",
                        "replacements": {
                            "cloud": "claude",
                            "God": "claude",
                            "my project": "MyProject",
                        },
                    }
                ),
                encoding="utf-8",
            )

            with patch("voiceprompt.config.config_path", return_value=path):
                settings = load_settings()

        self.assertEqual(settings.model, "base.en")
        self.assertNotIn("cloud", settings.replacements)
        self.assertNotIn("God", settings.replacements)
        self.assertEqual(settings.replacements["my project"], "MyProject")
        self.assertNotIn("brahmsulge", settings.replacements)
        self.assertEqual(settings.config_version, 8)
        self.assertEqual(settings.backend, "whisper")
        self.assertEqual(settings.cpu_threads, 4)
        self.assertFalse(settings.noise_suppression)

    def test_new_options_are_validated_without_switching_legacy_model(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "config.json"
            path.write_text(json.dumps({"model": "tiny.en", "backend": "unknown", "cpu_threads": 99, "capture_mode": "invalid"}))
            with patch("voiceprompt.config.config_path", return_value=path):
                settings = load_settings()
        self.assertEqual(settings.backend, "whisper")
        self.assertEqual(settings.model, "tiny.en")
        self.assertEqual(settings.cpu_threads, 12)
        self.assertEqual(settings.capture_mode, "auto")

    def test_updating_from_0_7_1_keeps_the_chosen_model_and_adds_idle_release(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "config.json"
            old = {"config_version": 8, "backend": "nemotron", "selected_model_id": "nemotron-q8", "nemotron_device": "vulkan",
                   "hotkey": "f8", "cpu_threads": 6, "onboarding_completed": True}
            path.write_text(json.dumps(old))
            settings = load_settings(path)
            self.assertEqual({key: getattr(settings, key) for key in old}, old)
            self.assertEqual(settings.idle_unload_minutes, 15)
            for saved, expected in ((0, 0), (30, 30), (7, 15), ("5", 15), (True, 15)):
                path.write_text(json.dumps({**old, "idle_unload_minutes": saved}))
                self.assertEqual(load_settings(path).idle_unload_minutes, expected)

    def test_cohere_choice_survives_a_restart_and_rejects_other_languages(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "config.json"
            path.write_text(json.dumps({"config_version": 8, "backend": "cohere", "selected_model_id": "cohere-nano-q4", "language": "fr"}))
            settings = load_settings(path)
        self.assertEqual((settings.backend, settings.selected_model_id, settings.language), ("cohere", "cohere-nano-q4", "en"))

    def test_parakeet_settings_migrate_and_retain_whisper_options(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "config.json"
            path.write_text(json.dumps({"config_version": 3, "backend": "parakeet", "model": "base.en", "beam_size": 3, "language": ""}))
            with patch("voiceprompt.config.config_path", return_value=path):
                settings = load_settings()
        self.assertEqual(settings.config_version, 8)
        self.assertEqual(settings.backend, "parakeet")
        self.assertEqual(settings.model, "base.en")
        self.assertEqual(settings.beam_size, 3)
        self.assertEqual(settings.language, "en")

    def test_nemotron_settings_keep_existing_dictation_preferences(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "config.json"
            path.write_text(json.dumps({"config_version": 4, "backend": "nemotron", "nemotron_device": "cpu", "hotkey": "f8", "model": "small.en", "language": "auto", "replacements": {"my project": "MyProject"}}))
            with patch("voiceprompt.config.config_path", return_value=path):
                settings = load_settings()
            self.assertEqual(settings.backend, "nemotron")
            self.assertEqual(settings.nemotron_device, "cpu")
            self.assertEqual(settings.language, "en")
            self.assertEqual(settings.hotkey, "f8")
            self.assertEqual(settings.model, "small.en")
            self.assertEqual(settings.replacements["my project"], "MyProject")
            path.write_text(json.dumps({"backend": "nemotron", "nemotron_device": "cuda"}))
            with patch("voiceprompt.config.config_path", return_value=path):
                self.assertEqual(load_settings().nemotron_device, "vulkan")

    def test_shortcuts_survive_a_restart_and_damaged_ones_fall_back(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "config.json"
            for saved, expected in (
                ({"hotkey": "ctrl+shift+space", "undo_hotkey": "ctrl+alt+z", "repaste_hotkey": "f9"}, ("ctrl+shift+space", "ctrl+alt+z", "f9")),
                ({"hotkey": "a", "undo_hotkey": "right_alt", "repaste_hotkey": 5}, ("right_ctrl", "", "")),
                ({"hotkey": "f8", "undo_hotkey": "f8"}, ("f8", "", "")),
            ):
                path.write_text(json.dumps({"config_version": 8, **saved}))
                settings = load_settings(path)
                self.assertEqual((settings.hotkey, settings.undo_hotkey, settings.repaste_hotkey), expected)

    def test_shortcuts_that_get_in_each_others_way_are_refused(self):
        for updates in ({"hotkey": ""}, {"hotkey": "space"}, {"undo_hotkey": "ctrl+win"}, {"undo_hotkey": "right_ctrl"},
                        {"undo_hotkey": "f9", "repaste_hotkey": "f9"}, {"hotkey": "ctrl+win", "undo_hotkey": "ctrl+win+z"},
                        {"hotkey": "left_ctrl", "undo_hotkey": "ctrl+alt+z"}):
            with self.assertRaises(ValueError, msg=updates):
                validate_settings(Settings(), updates)
        validate_settings(Settings(), {"undo_hotkey": "ctrl+alt+z", "repaste_hotkey": "ctrl+alt+v"})


if __name__ == "__main__":
    unittest.main()
