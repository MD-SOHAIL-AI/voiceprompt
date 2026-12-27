"""Feeds a model as a microphone would, with and without another busy app, and
reports how long the text took and how smooth that other app stayed."""
import json, multiprocessing as mp, os, sys, time
from dataclasses import replace
from pathlib import Path
tree = Path(sys.argv[1]).resolve(); sys.path.insert(0, str(tree))
label, library_folder, out = sys.argv[2], Path(sys.argv[3]), Path(sys.argv[4])
import ctypes as c, wave
import numpy as np

def app(stop, start, box):
    """Another app: draws a picture every 16 ms that takes 6 ms of work."""
    x = np.random.rand(160, 160); late = []; work = 0; start.wait(); at = time.perf_counter()
    while not stop.is_set():
        at += 1 / 60; pause = at - time.perf_counter()
        if pause > 0: time.sleep(pause)
        else: at = time.perf_counter()
        t = time.perf_counter()
        while time.thread_time() and time.perf_counter() - t < .5:
            x = x @ x; x /= x.max(); work += 1
            if work % 12 == 0: break
        late.append(max(0, time.perf_counter() - at))
    box.put((sorted(late), work))

def cpu(pid):
    k = c.WinDLL("kernel32"); k.OpenProcess.restype = c.c_void_p; k.GetProcessTimes.argtypes = [c.c_void_p] + [c.POINTER(c.c_ulonglong)] * 4; k.CloseHandle.argtypes = [c.c_void_p]
    h = k.OpenProcess(0x1000, False, pid); v = [c.c_ulonglong() for _ in range(4)]; k.GetProcessTimes(h, *[c.byref(a) for a in v]); k.CloseHandle(h); return (v[2].value + v[3].value) / 1e7

def dictate(worker, audio):
    worker.begin_session(""); began = time.perf_counter(); used = cpu(worker._process.pid)
    for i in range(0, len(audio), 1600):
        due = began + (i + 1600) / 16000; pause = due - time.perf_counter()
        if pause > 0: time.sleep(pause)
        worker.accept_audio(audio[i:i + 1600])
    end = max(time.perf_counter(), began + len(audio) / 16000); behind = time.perf_counter() - (began + len(audio) / 16000)
    used = cpu(worker._process.pid) - used; text = worker.finish_session()
    return text, time.perf_counter() - (began + len(audio) / 16000), behind, used / (len(audio) / 16000)

if __name__ == "__main__":
    from voiceprompt.backend_process import ManagedTranscriber
    from voiceprompt.config import Settings
    from voiceprompt.model_library import ModelLibrary
    with wave.open(str(tree / "voiceprompt/assets/nemotron-warmup.wav"), "rb") as s: speech = np.frombuffer(s.readframes(s.getnframes()), dtype="<i2").astype(np.float32) / 32768
    library = ModelLibrary(library_folder); rows = []
    for model_id in ("nemotron-q8", "cohere-nano-q4"):
        if model_id not in library.records:
            library.download(model_id)
            if library.thread: library.thread.join(1800)
        model = library.model(model_id)
        settings = replace(Settings(), selected_model_id=model_id, backend=model["engine"], nemotron_device="cpu")
        worker = ManagedTranscriber(library.runtime_settings(settings, verify=True)); worker.preload()
        for apps in (0, 1, os.cpu_count()):
            texts, waits, behinds, uses, lates = [], [], [], [], []
            for _ in range(3):
                stop, start, box = mp.Event(), mp.Event(), mp.Queue()
                busy = [mp.Process(target=app, args=(stop, start, box)) for _ in range(apps)]
                for b in busy: b.start()
                if busy: time.sleep(1.5)
                start.set(); text, wait, behind, used = dictate(worker, speech); stop.set()
                for _ in busy: lates += box.get()[0]
                for b in busy: b.join()
                texts.append(text); waits.append(wait); behinds.append(behind); uses.append(used)
            lates.sort(); at = lambda q: round(1000 * lates[int(q * (len(lates) - 1))], 1) if lates else None
            rows.append(dict(version=label, model=model_id, other_apps=apps, seconds_after_release=[round(w, 2) for w in waits], behind=[round(b, 2) for b in behinds], model_cpu_percent_of_a_core=round(100 * sum(uses) / 3), app_frame_ms_median=at(.5), app_frame_ms_p95=at(.95), app_frame_ms_p99=at(.99), same_text=len(set(texts)) == 1, text=texts[0][:60]))
            print(json.dumps(rows[-1]), flush=True)
        worker.close()
    library.close(); out.write_text("\n".join(json.dumps(r) for r in rows))
