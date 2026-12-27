"""Temporary: the app's own comparison with its real workers and engines."""
import json, sys, time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parents[1]))

if __name__ == "__main__":
    from huggingface_hub import hf_hub_download
    from voiceprompt import compare, graphics
    from voiceprompt.backend_process import ManagedTranscriber
    from voiceprompt.config import Settings
    print("COMPARE chip", graphics.chip())
    for backend, repo, name in (("nemotron", "", ""), ("cohere", "handy-computer/cohere-transcribe-2.0-nano-gguf", "cohere-transcribe-2.0-nano-Q4_K_M.gguf"),
                                ("compact", "handy-computer/parakeet-tdt_ctc-110m-gguf", "parakeet-tdt_ctc-110m-Q8_0.gguf")):
        settings = Settings(backend=backend)
        if backend == "nemotron":
            from voiceprompt.nemotron_assets import model_file
            settings.model_directory = str(Path(model_file()).parent)
        else:
            settings.model_directory = str(Path(hf_hub_download(repo, name)).parent)
        shown = compare.Comparison("sample")
        began = time.time()
        level = compare.run(shown, settings, compare.sample(), create=ManagedTranscriber, cancelled=lambda: False)
        compare.verdict(shown, level)
        graphics.trust().remember(graphics.engine(backend), level)
        print("COMPARE", backend, level, round(time.time() - began, 1), json.dumps(shown.public()), flush=True)
        # What the app does with that answer afterwards.
        worker = ManagedTranscriber(settings)
        worker.preload()
        print("COMPARE then", worker.loaded_model, "|", worker.fallback_reason, flush=True)
        worker.close()
