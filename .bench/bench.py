"""Temporary: compares speech engines on Windows. One model per process."""
import base64, ctypes as c, gzip, hashlib, json, os, random, subprocess, sys, tarfile, threading, time, urllib.request, wave, zipfile
from pathlib import Path
import numpy as np
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
WORK = Path(os.environ.get("BENCH_DIR", ROOT / "bench-data")); WORK.mkdir(exist_ok=True)
CLIPS = "https://github.com/AI4Bharat/NPTEL2020-Indian-English-Speech-Dataset/releases/download/v0.1/nptel-pure-set.tar.gz"
HC = "https://huggingface.co/handy-computer/{0}-gguf/resolve/main/{0}-{1}.gguf"

def fetch(url, path):
    path = Path(path)
    if not path.is_file():
        tmp = path.with_suffix(".part")
        with urllib.request.urlopen(url, timeout=120) as s, tmp.open("wb") as o:
            while chunk := s.read(1 << 20): o.write(chunk)
        tmp.replace(path)
    return path

def sha(path):
    d = hashlib.sha256()
    with open(path, "rb") as f:
        while b := f.read(1 << 20): d.update(b)
    return d.hexdigest()

def memory():
    class X(c.Structure):
        _fields_ = [("size", c.c_ulong), ("faults", c.c_ulong)] + [(n, c.c_size_t) for n in
            ("peak_ws", "ws", "a", "b", "c", "d", "pagefile", "peak_commit", "commit", "private_ws")] + [("shared", c.c_ulonglong)]
    k, x = c.WinDLL("kernel32"), X()
    k.GetCurrentProcess.restype = c.c_void_p
    f = k.K32GetProcessMemoryInfo; f.argtypes = [c.c_void_p, c.c_void_p, c.c_ulong]
    x.size = c.sizeof(x)
    if not f(k.GetCurrentProcess(), c.byref(x), x.size): return {}
    return {n: round(getattr(x, n) / 1048576) for n in ("peak_ws", "ws", "private_ws", "commit", "peak_commit")}

def clips(kind):
    base = WORK / "nptel-pure"
    wavs = []
    for w in sorted((base / "wav").glob("*.wav")):
        with wave.open(str(w)) as f: wavs.append((w, f.getnframes() / f.getframerate()))
    random.Random(7).shuffle(wavs)
    long = [w for w, d in wavs if 4 <= d <= 20]
    return {"main": long[:100], "more": long[100:200], "short": [w for w, d in wavs if d < 4]}[kind]

def load(w):
    with wave.open(str(w)) as f:
        assert f.getframerate() == 16000 and f.getnchannels() == 1
        return np.frombuffer(f.readframes(f.getnframes()), "<i2").astype(np.float32) / 32768

def nemo_runtime(version):
    folder = WORK / f"nemo-{version}"
    name = f"nemo-speech-{version}-windows-x86_64-vulkan"
    if not folder.exists():
        z = fetch(f"https://github.com/NVIDIA/NeMo-Speech.cpp/releases/download/v{version}/{name}.zip", WORK / f"{name}.zip")
        print("runtime", version, sha(z), flush=True)
        with zipfile.ZipFile(z) as a: a.extractall(folder)
    return folder / name / "bin"

class Nemo:
    def __init__(self, version, weights):
        import voiceprompt.nemotron as n
        n.runtime_directory = lambda: nemo_runtime(version)
        self.t = n.NemotronTranscriber("cpu", str(weights))
    def preload(self): self.t.preload()
    def run(self, x):
        self.t.begin_session(None)
        for i in range(0, len(x), 1600): self.t.accept_audio(x[i:i + 1600])
        a = time.perf_counter(); text = self.t.finish_session(); return text, time.perf_counter() - a

class Tcpp:
    def __init__(self, weights, stream=None, threads=4):
        self.w, self.stream, self.threads = weights, stream, threads
    def preload(self):
        import transcribe_cpp as t
        self.t = t
        self.m = t.Model(self.w, backend="cpu"); self.s = self.m.session(n_threads=self.threads)
    def run(self, x):
        t = self.t
        if self.stream is not None:
            with self.s.stream(language="en", family=t.ParakeetStreamOptions(att_context_right=self.stream)) as s:
                for i in range(0, len(x), 1600): s.feed(x[i:i + 1600])
                a = time.perf_counter(); s.finalize(); text = s.text().full if callable(s.text) else s.text.full
                return text, time.perf_counter() - a
        if len(x) < 16000: x = np.pad(x, (0, 16000 - len(x)))
        a = time.perf_counter()
        try: text = self.s.run(x, language="en", timestamps="none").text
        except t.TranscribeError as e:
            p = getattr(e, "partial_result", None); text = p.text if p else ""
        return text, time.perf_counter() - a

NEMO_Q8 = "https://huggingface.co/nvidia/nemotron-speech-streaming-en-0.6b/resolve/{}/nemotron-speech-streaming-en-0.6b.q8_0.gguf"
def make(name):
    kind, *rest = name.split("@")
    if kind == "nemo":
        rev = rest[1] if len(rest) > 1 else "ebe59e5a817142986528bbbee5dba8db7b38ed50"
        return Nemo(rest[0], fetch(NEMO_Q8.format(rev), WORK / f"nemotron-{rev[:8]}.gguf"))
    model, quant = rest[0], rest[1]
    return Tcpp(fetch(HC.format(model, quant), WORK / f"{model}-{quant}.gguf"), int(rest[2]) if len(rest) > 2 else None)

def child(name):
    out = {"name": name, "base": memory()}
    e = make(name)
    import re
    t = time.perf_counter(); e.preload(); out["load_s"] = round(time.perf_counter() - t, 2)
    e.run(load(clips("main")[0])); out["loaded"] = memory()
    for kind in ("main", "more", "short"):
        rows, sec, work, fin = [], 0, 0, []
        for w in clips(kind):
            x = load(w); a = time.perf_counter()
            try: text, f = e.run(x)
            except Exception as ex: text, f = "", 0; out.setdefault("errors", []).append(repr(ex)[:200])
            work += time.perf_counter() - a; sec += len(x) / 16000; fin.append(f); rows.append((w.stem[:12], text))
        out[kind] = {"rtf": round(work / sec, 4), "finish_ms": round(1000 * float(np.median(fin))), "finish_p90": round(1000 * float(np.percentile(fin, 90))), "rows": rows}
        out["mem_" + kind] = memory()
    print("RESULT " + base64.b64encode(gzip.compress(json.dumps(out).encode())).decode(), flush=True)
    print("SUMMARY", json.dumps({k: ({a: b for a, b in v.items() if a != "rows"} if isinstance(v, dict) else v) for k, v in out.items()}), flush=True)
    sys.stdout.flush(); os._exit(0)

if __name__ == "__main__":
    if sys.argv[1] == "--one": child(sys.argv[2])
    if not (WORK / "nptel-pure").exists():
        with tarfile.open(fetch(CLIPS, WORK / "clips.tgz")) as a: a.extractall(WORK, filter="data")
    print(os.environ.get("PROCESSOR_IDENTIFIER"), os.cpu_count(), flush=True)
    for name in sys.argv[1:]:
        r = subprocess.run([sys.executable, __file__, "--one", name], capture_output=True, text=True, encoding="utf-8", errors="replace")
        print(r.stdout, flush=True)
        if r.returncode: print("FAILED", name, r.returncode, r.stderr[-1500:], flush=True)
