"""Temporary: hashes of the 0.3.1 runtime and what each model writes for the warmup clip."""
import json, sys, wave
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import bench, numpy as np
with wave.open(str(bench.ROOT / "voiceprompt/assets/nemotron-warmup.wav")) as f: x = np.frombuffer(f.readframes(f.getnframes()), "<i2").astype(np.float32) / 32768
what = sys.argv[1]
if what.startswith("nemo"):
    v = what.split("@")[1]; folder = bench.nemo_runtime(v)
    z = bench.WORK / f"nemo-speech-{v}-windows-x86_64-vulkan.zip"
    print("FACT zip", v, z.stat().st_size, bench.sha(z)); print("FACT files", json.dumps({p.name: bench.sha(p) for p in sorted(folder.iterdir()) if p.suffix in {".dll", ".exe"}}))
    e = bench.make(what); e.preload(); print("FACT text", what, json.dumps(e.run(x)[0]), flush=True)
else:
    import voiceprompt.cohere as k
    engine, repo = (k.CohereTranscriber, "cohere-transcribe-2.0-nano") if what == "nano" else (k.CompactTranscriber, "parakeet-tdt_ctc-110m")
    bench.fetch(f"https://huggingface.co/handy-computer/{repo}-gguf/resolve/main/{engine.filename}", bench.WORK / engine.filename)
    t = engine("cpu", 4, str(bench.WORK)); t.preload(); print("FACT text", what, json.dumps(t._decode(x)), flush=True)
import os; os._exit(0)
