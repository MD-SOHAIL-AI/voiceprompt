"""Temporary: how long after letting go of the key the words arrive, old and new
app code, over a line that is as slow as a far server. Run once per tree."""
import http.server, json, os, ssl, statistics, sys, threading, time
tree, port = sys.argv[1], int(sys.argv[2])
sys.path.insert(0, tree)
import numpy as np
ORIGINAL = ssl.create_default_context
from voiceprompt import cloud
from voiceprompt.cloud import CloudTranscriber
import socket
class H(http.server.BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    def log_message(self, *_): pass
    def do_POST(self):
        if "chunked" in self.headers.get("Transfer-Encoding", ""):
            while size := int(self.rfile.readline() or b"0", 16):
                self.rfile.read(size); self.rfile.readline()
            self.rfile.readline()
        else: self.rfile.read(int(self.headers["Content-Length"]))
        time.sleep(0.2)  # The provider's own work, the same for both.
        raw = json.dumps({"results": {"channels": [{"alternatives": [{"transcript": "hello"}]}]}, "text": "hello", "transcript": "hello"}).encode()
        self.send_response(200); self.send_header("Content-Length", str(len(raw))); self.end_headers(); self.wfile.write(raw)
srv = http.server.ThreadingHTTPServer(("127.0.0.1", port), H); srv.daemon_threads = True
ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER); ctx.load_cert_chain("cert.pem", "key.pem")
srv.socket = ctx.wrap_socket(srv.socket, server_side=True, do_handshake_on_connect=False)
threading.Thread(target=srv.serve_forever, daemon=True).start()
# Every address of a provider leads to the server above.
real = socket.create_connection
def near(address, *a, **k): return real(("127.0.0.1", port), *a, **k)
socket.create_connection = near
def trusting(*a, **k):
    c = ORIGINAL(*a, **k); c.check_hostname = False; c.verify_mode = ssl.CERT_NONE; return c
ssl.create_default_context = trusting
sound = (np.random.default_rng(1).normal(size=16000 * 30) * 0.1).astype(np.float32)
for provider in ("deepgram", "groq", "sarvam", "elevenlabs"):
    for seconds in (3, 10, 20):
        took = []
        t = CloudTranscriber(provider, model="m", language="en", style="latin", key=lambda: "k")
        for turn in range(4):
            t.begin_session("")
            x = sound[:16000 * seconds]; start = time.monotonic()
            for i in range(0, len(x), 1600):
                time.sleep(max(0, start + (i + 1600) / 16000 / 2 - time.monotonic()))  # Twice as fast as speech, which is harder.
                t.accept_audio(x[i:i + 1600])
            a = time.monotonic(); text = t.finish_session(); took.append(time.monotonic() - a)
            assert text == "hello", text
        print("CLOUD", os.path.basename(tree), os.environ.get("RTT"), provider, seconds, "s", [round(v, 2) for v in took], "median", round(statistics.median(took), 2), flush=True)
os._exit(0)
