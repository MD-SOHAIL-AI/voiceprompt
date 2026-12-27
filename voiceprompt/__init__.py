"""VoicePrompt local push-to-talk dictation app."""

import os

# NumPy's math library reserves memory for one helper thread per processor. This
# app only copies and scales audio with it; speech engines have their own threads.
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")

from voiceprompt.dpi import enable_dpi_awareness

enable_dpi_awareness()

__all__ = ["__version__"]

__version__ = "2.0.1"
