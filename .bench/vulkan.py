"""Temporary: does Nemotron's Vulkan path give the same words with both engines?
Uses Mesa's software Vulkan, so the speed says nothing about a real graphics card."""
import ctypes as c, os, resource, sys, tarfile, time
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).parent))
version, device, count = sys.argv[1], sys.argv[2], int(sys.argv[3])
os.environ["GGML_VK_VISIBLE_DEVICES"] = "0"
import bench
if not (bench.WORK / "nptel-pure").exists():
    with tarfile.open(bench.fetch(bench.CLIPS, bench.WORK / "clips.tgz")) as a: a.extractall(bench.WORK, filter="data")
name = f"nemo-speech-{version}-linux-x86_64-vulkan"
folder = bench.WORK / name
if not folder.exists():
    with tarfile.open(bench.fetch(f"https://github.com/NVIDIA/NeMo-Speech.cpp/releases/download/v{version}/{name}.tar.gz", bench.WORK / f"{name}.tgz")) as a: a.extractall(bench.WORK, filter="data")
import voiceprompt.nemotron as n
os.add_dll_directory = lambda path: None
real = c.CDLL
n.c.CDLL = lambda path, *a, **k: real(str(folder / "lib/libnemo_speech_asr_c.so") if "nemo_speech_asr_c" in str(path) else path, *a, **k)
n.runtime_directory = lambda: folder / "lib"
t = n.NemotronTranscriber(device, str(bench.fetch(bench.NEMO_Q8.format("ebe59e5a817142986528bbbee5dba8db7b38ed50"), bench.WORK / "nemotron-ebe59e5a.gguf")))
a = time.perf_counter(); t.preload()
print(version, device, "load", round(time.perf_counter() - a, 1), t.loaded_model, "peak", resource.getrusage(resource.RUSAGE_SELF).ru_maxrss // 1024, flush=True)
for w in bench.clips("main")[:count]:
    x = bench.load(w); a = time.perf_counter()
    text, f = bench.Nemo.run(type("X", (), {"t": t})(), x)
    print("VK", version, device, w.stem[:12], round(len(x) / 16000, 1), "s took", round(time.perf_counter() - a, 1), "finish", round(f, 2), "|", text, flush=True)
os._exit(0)
