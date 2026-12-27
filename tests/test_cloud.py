from __future__ import annotations

from dataclasses import asdict, replace
from datetime import datetime
import io
import json
from pathlib import Path
import tempfile
import time
import unittest
from unittest.mock import MagicMock, patch
import urllib.error
import wave

import numpy as np

from voiceprompt import cloud, meter, prompts, vault
from voiceprompt.cloud import PROVIDERS, RATE, CloudError, CloudTranscriber, Service, pieces, transcribe
from voiceprompt.config import Settings, load_settings, validate_settings
from voiceprompt.stats import Stats
from voiceprompt.tanglish import romanise

KEY = "test-key-that-must-stay-secret"
SOUND = np.sin(np.arange(RATE * 2) / 20).astype(np.float32) * 0.2

# What each service answers, in the shape its own documentation shows.
ANSWERS = {
    "deepgram": [{"results": {"channels": [{"alternatives": [{"transcript": "hello there"}]}]}}],
    "sarvam": [{"transcript": "hello there", "language_code": "en-IN"}],
    "groq": [{"text": " hello there"}],
    "openai": [{"text": "hello there", "languages": [{"code": "en"}]}],
    "gemini": [{"candidates": [{"content": {"parts": [{"text": "thinking", "thought": True}, {"text": "hello there"}]}, "finishReason": "STOP"}],
                "usageMetadata": {"totalTokenCount": 91}}],
    "assemblyai": [{"upload_url": "https://cdn.assemblyai.com/upload/1"}, {"id": "abcd-1234", "status": "queued"}, {"status": "processing"},
                   {"status": "completed", "text": "hello there"}],
    "elevenlabs": [{"text": "hello there"}],
    "azure": [{"durationMilliseconds": 2000, "combinedPhrases": [{"text": "hello there"}]}],
    "speechmatics": [{"id": "job123"}, {"job": {"status": "running"}}, {"job": {"status": "done"}}, "hello\nthere\n"],
    "gladia": [{"audio_url": "https://api.gladia.io/file/1"}, {"id": "45463597-20b7", "result_url": "https://api.gladia.io/x"}, {"status": "processing"},
               {"status": "done", "result": {"transcription": {"full_transcript": "hello there"}}}],
}


class Wire:
    """Stands in for the internet and remembers every request."""

    def __init__(self, answers, headers=()):
        self.answers, self.headers, self.requests = list(answers), dict(headers), []

    def __call__(self, request, timeout):
        self.requests.append(request)
        answer = self.answers.pop(0)
        if isinstance(answer, Exception):
            raise answer
        return 200, self.headers, answer.encode() if isinstance(answer, str) else json.dumps(answer).encode()


def refusal(code, text=""):
    return urllib.error.HTTPError("https://example.test/?secret", code, "no", {}, io.BytesIO(text.encode()))


def ask(provider, wire, language="en", **options):
    service = Service(provider, KEY, resource="my-resource", send=wire)
    return transcribe(service, options.pop("sound", SOUND), model=PROVIDERS[provider].models[0], language=language, **options)


@patch("voiceprompt.cloud.time.sleep", MagicMock())
class ProviderTests(unittest.TestCase):
    def test_every_provider_returns_words_and_what_they_used(self):
        self.assertEqual(set(ANSWERS), set(PROVIDERS))
        for name, answers in ANSWERS.items():
            with self.subTest(provider=name):
                wire = Wire(answers)
                text, used = ask(name, wire)
                self.assertEqual(text, "hello there")
                self.assertEqual(used["requests"], 1)
                self.assertEqual(used["seconds"], 10 if name == "groq" else 2)
                self.assertEqual(used.get("tokens"), 91 if name == "gemini" else None)
                self.assertFalse(wire.answers)

    def test_the_key_goes_to_its_own_provider_and_never_into_an_address(self):
        for name, answers in ANSWERS.items():
            with self.subTest(provider=name):
                wire = Wire(answers)
                ask(name, wire)
                for request in wire.requests:
                    host = PROVIDERS[name].host
                    self.assertTrue(request.host == host or host.startswith(".") and request.host == "my-resource" + host)
                    self.assertTrue(request.full_url.startswith("https://"))
                    self.assertNotIn(KEY, request.full_url)
                    self.assertEqual(sum(KEY in value for value in request.headers.values()), 1)
                    self.assertNotIn(KEY.encode(), request.data or b"")

    def test_an_azure_resource_cannot_send_the_key_elsewhere(self):
        for resource in ("", "evil.test/", "a@b", "x.y", "-a"):
            with self.assertRaises(CloudError):
                Service("azure", KEY, resource=resource, send=Wire([])).ask("/x")

    def test_a_job_number_cannot_change_the_address(self):
        wire = Wire([{"upload_url": "u"}, {"id": "../../v1/account"}])
        with self.assertRaises(CloudError):
            ask("assemblyai", wire)
        self.assertEqual(len(wire.requests), 2)

    def test_redirects_are_not_followed(self):
        self.assertIsNone(cloud._NoRedirects().redirect_request(None, None, 302, "", {}, "https://evil.test"))

    def test_tamil_and_tanglish_are_asked_for_in_each_providers_way(self):
        wire = Wire([{"transcript": "naan office-ku varen"}])
        self.assertEqual(ask("sarvam", wire, "mix", style="latin")[0], "naan office-ku varen")
        self.assertIn(b"\r\n\r\ntranslit\r\n", wire.requests[0].data)
        wire = Wire([{"transcript": "நான் office-க்கு வரேன்"}])
        self.assertEqual(ask("sarvam", wire, "mix", style="tamil")[0], "நான் office-க்கு வரேன்")
        self.assertIn(b"\r\n\r\ncodemix\r\n", wire.requests[0].data)
        wire = Wire([{"text": "நான் office-க்கு வரேன்"}])
        self.assertEqual(ask("elevenlabs", wire, "mix", style="latin")[0], "naan office-kku varen")
        wire = Wire(ANSWERS["deepgram"])
        ask("deepgram", wire, "ta")
        self.assertIn("language=ta", wire.requests[0].full_url)
        wire = Wire(ANSWERS["gladia"])
        ask("gladia", wire, "mix")
        self.assertEqual(json.loads(wire.requests[1].data)["language_config"], {"languages": ["ta", "en"], "code_switching": True})
        self.assertFalse(cloud.allowed("groq", "mix"))
        self.assertFalse(cloud.allowed("openai", "ta"))

    def test_long_recordings_are_cut_in_silence(self):
        sound = np.concatenate([SOUND] * 20)  # Forty seconds.
        sound[RATE * 21:RATE * 21 + 4000] = 0
        found = pieces(sound, 28)
        self.assertEqual([len(part) for part in found], [RATE * 21 + 800, len(sound) - RATE * 21 - 800])
        wire = Wire([{"transcript": "one"}, {"transcript": "two"}])
        self.assertEqual(ask("sarvam", wire, sound=sound), ("one two", {"requests": 2, "seconds": 40}))

    def test_sound_is_sent_as_an_ordinary_wav(self):
        with wave.open(io.BytesIO(cloud.wav(SOUND))) as file:
            self.assertEqual((file.getnchannels(), file.getsampwidth(), file.getframerate(), file.getnframes()), (1, 2, RATE, len(SOUND)))

    def test_refusals_say_what_to_do_and_never_repeat_the_request(self):
        for error, reason in ((refusal(401), "key"), (refusal(400, "API key not valid"), "key"), (refusal(402), "credit"), (refusal(429, "rate limit"), "limit"),
                              (refusal(429, "insufficient_quota"), "credit"), (refusal(404), "model"), (refusal(422), "input"), (refusal(503), "busy"),
                              (urllib.error.URLError(OSError("no route to secret")), "offline"), (TimeoutError(), "busy")):
            with self.subTest(reason=reason), self.assertRaises(CloudError) as caught:
                ask("groq", Wire([error]))
            self.assertEqual(caught.exception.reason, reason)
            self.assertNotIn("secret", str(caught.exception))
            self.assertIsNone(caught.exception.__cause__)

    def test_a_strange_answer_is_a_plain_error(self):
        for answer in ({}, "<html>", {"results": {"channels": []}}):
            with self.assertRaises(CloudError) as caught:
                ask("deepgram", Wire([answer]))
            self.assertEqual(caught.exception.reason, "service")

    def test_a_retired_gemini_model_gives_way_to_the_newest(self):
        wire = Wire([refusal(404), *ANSWERS["gemini"]])
        self.assertEqual(ask("gemini", wire)[0], "hello there")
        self.assertIn("gemini-flash-latest", wire.requests[1].full_url)

    def test_checking_a_key_costs_nothing(self):
        for name in PROVIDERS:
            wire = Wire([{}])
            asked = cloud.check(name, KEY, send=wire)
            self.assertEqual(asked, bool(wire.requests))
            self.assertTrue(all(request.get_method() == "GET" for request in wire.requests))
        with self.assertRaises(CloudError):
            cloud.check("groq", KEY, send=Wire([refusal(401)]))


class TranscriberTests(unittest.TestCase):
    def make(self, wire, provider="groq", **options):
        self.used = []
        made = CloudTranscriber(provider, model=PROVIDERS[provider].models[0], language="en", style="latin", key=lambda: KEY,
                                used=lambda name, amounts: self.used.append((name, amounts)), send=wire, **options)
        made.preload()
        made.begin_session("ForgeX, Gemini")
        for start in range(0, len(SOUND), 1600):
            made.accept_audio(SOUND[start:start + 1600])
        return made

    def test_words_and_use_are_recorded(self):
        wire = Wire(ANSWERS["groq"], {"X-RateLimit-Remaining-Requests": "71"})
        made = self.make(wire)
        self.assertEqual(made.finish_session(), "hello there")
        self.assertEqual(self.used, [("groq", {"requests": 1, "seconds": 10})])
        self.assertEqual(made.quota, {"requests": 71})
        self.assertIn(b"ForgeX, Gemini", wire.requests[0].data)

    def test_silence_costs_nothing(self):
        made = self.make(Wire([]))
        made.begin_session()
        self.assertEqual(made.finish_session(), "")

    def test_a_local_model_steps_in_and_says_so(self):
        local = MagicMock()
        local.finish_session.return_value = "from this computer"
        made = self.make(Wire([refusal(503)]), local=lambda: local)
        self.assertEqual(made.finish_session(), "from this computer")
        self.assertIn("Your local model wrote this one.", made.fallback_reason)
        self.assertEqual(sum(len(call.args[0]) for call in local.accept_audio.call_args_list), len(SOUND))
        local.close.assert_called_once()
        self.assertEqual(self.used, [])

    def test_without_a_local_model_the_first_reason_is_told(self):
        broken = MagicMock()
        broken.preload.side_effect = RuntimeError("no memory")
        for local in (None, lambda: None, lambda: broken):
            made = self.make(Wire([refusal(402)]), local=local)
            with self.assertRaises(CloudError) as caught:
                made.finish_session()
            self.assertEqual(caught.exception.reason, "credit")

    def test_the_persons_limit_stops_the_request_before_it_is_sent(self):
        def full(_):
            raise CloudError("limit", "Your daily limit is reached.")
        wire = Wire([])
        with self.assertRaises(CloudError):
            self.make(wire, room=full).finish_session()
        self.assertEqual(wire.requests, [])

    def test_a_cancelled_recording_is_never_sent(self):
        wire = Wire([])
        made = self.make(wire, local=lambda: self.fail("no local model for a cancelled recording"))
        made.cancellation()()
        with self.assertRaises(CloudError) as caught:
            made.finish_session()
        self.assertEqual((caught.exception.reason, wire.requests), ("cancelled", []))

    def test_no_key_is_told_before_recording(self):
        made = CloudTranscriber("groq", model="m", language="en", style="latin", key=lambda: "")
        with self.assertRaises(CloudError):
            made.preload()


class PromptTests(unittest.TestCase):
    def options(self, wire):
        self.used = []
        return dict(key=KEY, model="gemini-3.8-flash", used=lambda name, amounts: self.used.append(amounts), cancelled=lambda: False, send=wire)

    def answer(self, text):
        return [{"candidates": [{"content": {"parts": [{"text": text}]}, "finishReason": "STOP"}], "usageMetadata": {"totalTokenCount": 40}}]

    def test_only_text_is_sent_and_tokens_are_counted(self):
        wire = Wire(self.answer("```\nBuild a login page.\n```"))
        self.assertEqual(prompts.improve("so um build me like a login page", **self.options(wire)), "Build a login page.")
        sent = json.loads(wire.requests[0].data)
        self.assertEqual(sent["contents"][0]["parts"], [{"text": "so um build me like a login page"}])
        self.assertEqual(self.used, [{"requests": 1, "tokens": 40}])

    def test_an_edit_keeps_the_edges_of_the_selection(self):
        wire = Wire(self.answer("shorter\n"))
        self.assertEqual(prompts.edit("  a long sentence\n", "make this shorter", **self.options(wire)), "  shorter\n")
        with self.assertRaises(CloudError):
            prompts.edit("x" * 20_001, "shorter", **self.options(Wire([])))

    def test_an_unfinished_answer_is_not_used_but_is_counted(self):
        cut = self.answer("half a pro")
        cut[0]["candidates"][0]["finishReason"] = "MAX_TOKENS"
        with self.assertRaises(CloudError):
            prompts.improve("words", **self.options(Wire(cut)))
        self.assertEqual(self.used, [{"requests": 1, "tokens": 40}])


class SettingsTests(unittest.TestCase):
    def test_nothing_goes_to_the_cloud_without_a_yes(self):
        with self.assertRaises(ValueError):
            validate_settings(Settings(), {"speech_source": "cloud", "cloud_provider": "groq"})
        with self.assertRaises(ValueError):
            validate_settings(Settings(), {"prompt_mode": True})
        agreed = validate_settings(Settings(), {"speech_source": "cloud", "cloud_provider": "groq", "cloud_agreed": {"groq": True}})
        self.assertEqual(agreed.spoken_language, "en")
        with self.assertRaises(ValueError):  # A yes for one provider is not one for another.
            validate_settings(agreed, {"cloud_provider": "deepgram"})
        with self.assertRaises(ValueError):
            validate_settings(agreed, {"cloud_language": "mix"})

    def test_a_damaged_choice_goes_back_to_the_local_model(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "config.json"
            data = {**asdict(Settings()), "speech_source": "cloud", "cloud_agreed": {"groq": "yes", "gemini": True, "x": True},
                    "cloud_limits": {"groq:requests": 50, "groq:x": 1, "gemini:tokens": -4}, "cloud_models": {"groq": "a b"}, "cloud_provider": "nobody"}
            path.write_text(json.dumps(data))
            settings = load_settings(path)
        self.assertEqual((settings.speech_source, settings.cloud_provider), ("local", "deepgram"))
        self.assertEqual((settings.cloud_agreed, settings.cloud_limits, settings.cloud_models), ({"gemini": True}, {"groq:requests": 50}, {}))


class PreviewTests(unittest.TestCase):
    def test_the_sample_list_matches_the_real_one(self):
        path = Path(__file__).resolve().parents[1] / "desktop/src/lib/sample-providers.json"
        self.assertEqual(json.loads(path.read_text(encoding="utf-8")),
                         [{"id": item.id, "name": item.name, "about": item.about, "offer": item.offer, "note": item.note, "tamil": item.tamil,
                           "models": list(item.models), "keyPage": item.key_page, "unit": item.unit, "published": dict(item.limits)}
                          for item in PROVIDERS.values()])


class MeterTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.stats = Stats(Path(directory.name) / "days.json")

    def test_a_provider_begins_its_day_on_its_own_clock(self):
        at = datetime.fromisoformat("2026-12-27T07:59:00+00:00").timestamp()
        self.assertEqual(datetime.fromtimestamp(meter.day_start("gemini", at)).timestamp(), datetime.fromisoformat("2026-12-26T08:00:00+00:00").timestamp())
        self.assertEqual(meter.day_start("gemini", at + 60), at + 60)
        self.assertEqual(meter.day_start("groq", at), datetime.fromisoformat("2026-12-27T00:00:00+00:00").timestamp())

    def test_own_limits_warn_and_then_stop(self):
        settings = replace(Settings(), cloud_limits={"groq:requests": 5})
        for _ in range(4):
            meter.room(self.stats, settings, "groq", requests=1, seconds=2)
            self.stats.used("groq", requests=1, seconds=10)
        state = meter.today(self.stats, settings, "groq")
        self.assertEqual((state["near"], state["full"], state["share"]), (True, False, 0.8))
        self.assertEqual(state["rows"], [{"unit": "requests", "used": 4, "limit": 5, "own": True}, {"unit": "seconds", "used": 40, "limit": 7200, "own": False}])
        self.stats.used("groq", requests=1)
        self.assertTrue(meter.today(self.stats, settings, "groq")["full"])
        with self.assertRaises(CloudError):
            meter.room(self.stats, settings, "groq", requests=1)

    def test_a_published_figure_only_informs(self):
        self.stats.used("groq", requests=150)
        meter.room(self.stats, Settings(), "groq", requests=1)
        self.assertFalse(meter.today(self.stats, Settings(), "groq")["full"])

    def test_the_meter_and_the_totals_read_one_record(self):
        self.stats.used("groq", requests=3, seconds=31)
        self.assertEqual(meter.today(self.stats, Settings(), "groq")["rows"][0]["used"], self.stats.summary()["use"]["groq"]["all"]["requests"])


class KeyTests(unittest.TestCase):
    def tearDown(self):
        vault._memory.clear()

    def test_keys_are_kept_replaced_and_removed(self):
        with patch.dict("os.environ", {"VOICEPROMPT_ACCEPTANCE_DIR": "x"}):
            vault.save("groq", f"  {KEY}\n")
            self.assertEqual(vault.read("groq"), KEY)
            vault.remove("groq")
            self.assertEqual(vault.read("groq"), "")
            for bad in ("", "short", "with a space in it", "line\r\nbreak-line", None, "க" * 20):
                with self.assertRaises(ValueError):
                    vault.save("groq", bad)


class TanglishTests(unittest.TestCase):
    def test_it_reads_the_way_people_type(self):
        for tamil, latin in {"வணக்கம்": "vanakkam", "ரொம்ப நன்றி": "romba nandri", "எப்படி இருக்கீங்க?": "eppadi irukkeenga?", "தமிழ்": "thamizh",
                             "காற்று": "kaatru", "மச்சான்": "machaan", "இந்த code": "indha code", "plain English 123": "plain English 123"}.items():
            self.assertEqual(romanise(tamil), latin)


if __name__ == "__main__":
    unittest.main()
