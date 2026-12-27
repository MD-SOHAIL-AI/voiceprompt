"""The connection to a cloud provider, against a real server on this computer."""
from __future__ import annotations

import http.client
import http.server
import json
import socket
import threading
import time
import unittest

import numpy as np

from voiceprompt.cloud import RATE, CloudError, CloudTranscriber
from voiceprompt.wire import Line

SPEECH = np.sin(np.arange(RATE * 2) / 20).astype(np.float32) * 0.2
QUIET = np.zeros(RATE // 2, dtype=np.float32)
WORDS = {"deepgram": {"results": {"channels": [{"alternatives": [{"transcript": "hello there"}]}]}},
         "sarvam": {"transcript": "hello there"}, "elevenlabs": {"text": "hello there"}, "groq": {"text": "hello there"}}


class Server:
    """Answers like a provider and remembers what reached it, and when."""

    def __init__(self, answer):
        self.requests, self.connections, self.answer = [], 0, answer
        outer = self

        class Handler(http.server.BaseHTTPRequestHandler):
            protocol_version = "HTTP/1.1"

            def setup(self):
                super().setup()
                outer.connections += 1

            def log_message(self, *_):
                pass

            def do_POST(self):
                item = {"path": self.path, "headers": {name.lower(): value for name, value in self.headers.items()}, "body": b"", "chunked": "chunked" in self.headers.get("Transfer-Encoding", ""), "done": False}
                outer.requests.append(item)
                if item["chunked"]:
                    while size := int(self.rfile.readline() or b"-1", 16):
                        if size < 0:
                            return  # The other side hung up.
                        item["body"] += self.rfile.read(size)
                        self.rfile.readline()
                    self.rfile.readline()
                else:
                    item["body"] = self.rfile.read(int(self.headers["Content-Length"]))
                item["done"] = True
                status, body = outer.answer(item)
                raw = json.dumps(body).encode()
                self.send_response(status)
                self.send_header("Content-Length", str(len(raw)))
                self.end_headers()
                self.wfile.write(raw)

        self.server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.server.daemon_threads = True
        threading.Thread(target=self.server.serve_forever, kwargs={"poll_interval": 0.02}, daemon=True).start()

    def line(self):
        return Line("test", connect=lambda timeout: http.client.HTTPConnection("127.0.0.1", self.server.server_port, timeout=timeout))

    def close(self):
        self.server.shutdown()
        self.server.server_close()


def wait(check):
    end = time.monotonic() + 5
    while not check():
        if time.monotonic() > end:
            raise AssertionError("It did not happen in time.")
        time.sleep(0.01)


class SpokenTests(unittest.TestCase):
    def cloud(self, provider="deepgram", answer=None, **options):
        self.server = Server(answer or (lambda _: (200, WORDS[provider])))
        self.addCleanup(self.server.close)
        self.used = []
        talker = CloudTranscriber(provider, model="m", language=options.pop("language", "en"), style="latin", key=lambda: "secret-key",
                                  used=lambda *a: self.used.append(a), line=self.server.line(), **options)
        self.addCleanup(talker.close)
        return talker

    def say(self, talker, *sounds):
        talker.begin_session("VoicePrompt")
        for sound in sounds:
            for start in range(0, len(sound), 1600 * 2):
                talker.accept_audio(sound[start:start + 1600 * 2])

    def test_the_sound_is_there_before_the_key_is_let_go(self):
        for provider in ("deepgram", "sarvam", "elevenlabs"):
            with self.subTest(provider=provider):
                talker = self.cloud(provider)
                self.say(talker, SPEECH)
                expected = (np.clip(SPEECH, -1, 1) * 32767).astype("<i2").tobytes()
                wait(lambda: self.server.requests and expected in self.server.requests[0]["body"])
                self.assertFalse(self.server.requests[0]["done"])
                self.assertEqual(talker.finish_session(), "hello there")
                self.assertEqual(len(self.server.requests), 1)
                self.assertEqual(self.used, [(provider, {"requests": 1, "seconds": 2.0})])

    def test_plain_sound_is_named_the_way_each_provider_asks(self):
        talker = self.cloud()
        self.say(talker, SPEECH)
        talker.finish_session()
        self.assertIn("encoding=linear16&sample_rate=16000&channels=1", self.server.requests[0]["path"])
        self.assertNotIn("secret-key", self.server.requests[0]["path"])
        for provider, field in (("sarvam", b"\r\n\r\npcm_s16le\r\n"), ("elevenlabs", b"\r\n\r\npcm_s16le_16\r\n")):
            talker = self.cloud(provider)
            self.say(talker, SPEECH)
            talker.finish_session()
            body = self.server.requests[0]["body"]
            mark = self.server.requests[0]["headers"]["content-type"].split("boundary=")[1].encode()
            self.assertIn(field, body)
            self.assertTrue(body.endswith(b"\r\n--" + mark + b"--\r\n"))

    def test_one_connection_serves_every_dictation(self):
        talker = self.cloud()
        for _ in range(3):
            self.say(talker, SPEECH)
            self.assertEqual(talker.finish_session(), "hello there")
        self.assertEqual(self.server.connections, 1)

    def test_other_providers_get_a_whole_file_over_the_open_connection(self):
        talker = self.cloud("groq")
        self.say(talker, SPEECH)
        wait(lambda: self.server.connections == 1)
        self.assertEqual(self.server.requests, [])
        self.assertEqual(talker.finish_session(), "hello there")
        self.assertIn(b"RIFF", self.server.requests[0]["body"])
        self.assertEqual(self.server.connections, 1)

    def test_a_tap_or_an_early_escape_sends_nothing(self):
        talker = self.cloud()
        self.say(talker, SPEECH[:RATE // 4])
        talker.interrupt()
        talker.abort_session()
        time.sleep(0.1)
        self.assertEqual(self.server.requests, [])

    def test_escape_ends_the_request_without_an_answer(self):
        talker = self.cloud()
        self.say(talker, SPEECH)
        wait(lambda: self.server.requests)
        talker.interrupt()
        talker.abort_session()
        time.sleep(0.1)
        self.assertFalse(self.server.requests[0]["done"])
        self.say(talker, SPEECH)  # The next one starts afresh.
        self.assertEqual(talker.finish_session(), "hello there")

    def test_a_refusal_of_plain_sound_loses_no_words(self):
        talker = self.cloud(answer=lambda item: (400, {"err": "unsupported"}) if item["chunked"] else (200, WORDS["deepgram"]))
        for _ in range(2):
            self.say(talker, SPEECH)
            self.assertEqual(talker.finish_session(), "hello there")
        self.assertEqual([item["chunked"] for item in self.server.requests], [True, False, False])
        self.assertIn(b"RIFF", self.server.requests[1]["body"])

    def test_silence_where_somebody_spoke_is_asked_again_once(self):
        empty = {"results": {"channels": [{"alternatives": [{"transcript": ""}]}]}}
        talker = self.cloud(answer=lambda item: (200, empty if item["chunked"] else WORDS["deepgram"]))
        self.say(talker, SPEECH)
        self.assertEqual(talker.finish_session(), "hello there")

    def test_a_bad_key_is_said_once(self):
        talker = self.cloud(answer=lambda _: (401, {"err": "no"}))
        self.say(talker, SPEECH)
        with self.assertRaises(CloudError) as caught:
            talker.finish_session()
        self.assertEqual(caught.exception.reason, "key")
        self.assertEqual(len(self.server.requests), 1)

    def test_the_daily_limit_stops_the_sound_on_its_way(self):
        def room(seconds):
            if seconds > 1.5:
                raise CloudError("limit", "Your daily limit is reached.")
        talker = self.cloud(room=room)
        self.say(talker, SPEECH)
        with self.assertRaises(CloudError) as caught:
            talker.finish_session()
        self.assertEqual(caught.exception.reason, "limit")
        self.assertFalse(any(item["done"] for item in self.server.requests))

    def test_a_long_recording_is_cut_only_in_a_pause(self):
        talker = self.cloud("sarvam")
        self.say(talker, *[SPEECH] * 7, QUIET, *[SPEECH] * 4)
        self.assertEqual(talker.finish_session(), "hello there hello there")
        self.assertEqual([item["chunked"] for item in self.server.requests], [True, True])
        self.assertEqual(self.used[0][1]["requests"], 2)

    def test_a_long_recording_without_a_pause_goes_the_ordinary_way(self):
        talker = self.cloud("sarvam")
        self.say(talker, *[SPEECH] * 16)
        self.assertEqual(talker.finish_session(), "hello there hello there")
        self.assertEqual([item["chunked"] for item in self.server.requests if item["done"]], [False, False])

    def test_a_server_that_hung_up_is_called_again(self):
        talker = self.cloud("groq")
        self.say(talker, SPEECH)
        talker.finish_session()
        talker._line._connection.sock.shutdown(socket.SHUT_RDWR)
        self.say(talker, SPEECH)
        self.assertEqual(talker.finish_session(), "hello there")

    def test_no_server_is_offline_and_keeps_the_recording_for_the_local_model(self):
        with socket.socket() as probe:
            probe.bind(("127.0.0.1", 0))
            port = probe.getsockname()[1]
        line = Line("test", connect=lambda timeout: http.client.HTTPConnection("127.0.0.1", port, timeout=timeout))
        talker = CloudTranscriber("deepgram", model="m", language="en", style="latin", key=lambda: "k", line=line)
        self.addCleanup(talker.close)
        self.say(talker, SPEECH)
        with self.assertRaises(CloudError) as caught:
            talker.finish_session()
        self.assertEqual(caught.exception.reason, "offline")


if __name__ == "__main__":
    unittest.main()
