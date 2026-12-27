# Third-party software and models

VoicePrompt's application code uses the MIT license. This does not relicense its
dependencies, native libraries, model weights, or bundled public warmup speech.

- Tauri, React, Zustand, Radix UI and Lucide retain their MIT / Apache-2.0 / ISC
  upstream terms. The desktop dependency lockfiles identify the exact versions.
- The typefaces of the themes (Saira, Archivo, Urbanist, Lexend and others) are
  bundled under the SIL Open Font License 1.1. Their copyright notices and the
  complete license are in desktop/src/assets/fonts/OFL.txt and licenses/ in the
  packaged application. Fonts are loaded locally, without a font service.
- Qt / PySide6 / Shiboken are used only by the explicit legacy source interface,
  under LGPLv3 / GPLv3 / commercial terms as applicable. The new native package
  excludes Qt. Legacy builds keep their Qt libraries as separate replaceable DLLs.
  Source: https://code.qt.io/pyside/pyside-setup.git and https://code.qt.io/qt/qtbase.git
  Qt licensing: https://doc.qt.io/qt-6/licensing.html
- PyInstaller: GPL with its bootloader exception; see the bundled license.
- faster-whisper, Whisper models, and CTranslate2: their upstream MIT licenses.
- ONNX Runtime and sherpa-onnx: their upstream MIT / Apache-2.0 licenses.
- Moonshine runtime and weights: their upstream runtime and model-specific terms.
- NVIDIA NeMo-Speech.cpp: Apache-2.0 plus its third-party notices. Downloaded
  runtime archives retain share/licenses/nemo-speech beside the native binaries.
- NVIDIA Nemotron model weights: NVIDIA Open Model License, separate from the
  runtime and application licenses. Model source and governing terms:
  https://huggingface.co/nvidia/nemotron-speech-streaming-en-0.6b
- Parakeet model weights: see their model-specific terms at
  https://huggingface.co/nvidia/parakeet-tdt-0.6b-v2
- transcribe.cpp and its bundled ggml libraries: MIT. Source and notices:
  https://github.com/handy-computer/transcribe.cpp
- Cohere Transcribe 2 Nano model weights: Apache-2.0, by Cohere Labs, converted
  to GGUF by the transcribe.cpp project. Model sources:
  https://huggingface.co/CohereLabs/cohere-transcribe-2.0-nano and
  https://huggingface.co/handy-computer/cohere-transcribe-2.0-nano-gguf
- Parakeet TDT-CTC 110M model weights: CC-BY-4.0, by NVIDIA, converted to GGUF and
  quantized by the transcribe.cpp project. Model sources:
  https://huggingface.co/nvidia/parakeet-tdt_ctc-110m and
  https://huggingface.co/handy-computer/parakeet-tdt_ctc-110m-gguf
- RNNoise native library: BSD-3-Clause; the optional pyrnnoise distribution and
  all third-party components retain their respective licenses.
- NumPy, soxr, sounddevice/PortAudio, Pillow, pynput, keyring, and other Python
  dependencies retain their upstream licenses. Full installed license texts
  are collected under licenses/ in each packaged release.
- Public Nemotron warmup speech: VoiceArena, MonsoonASR Open ASR leaderboard,
  Indian English, sample 40631389_215_58_229_71, CC BY 4.0. Converted to 16 kHz
  mono PCM; speech content unchanged. See voiceprompt/assets/README.md.

- Minisign-verify 0.3.0, Frank Denis and its cryptographic contributors: MIT and
  the retained upstream notices. Unmodified source is pinned under
  `desktop/src-tauri/vendor/minisign-verify`; update releases include its license
  and source revision under `licenses/minisign-verify`.

Model files are downloaded from their providers and are not embedded in the
application installer. The Dictation and Settings screens identify the selected engine;
provider model cards above and the runtime's retained notices govern those files.

You may replace the LGPL Qt DLLs with compatible builds and debug modifications
to those libraries; application terms do not prohibit that activity. This notice
does not remove any rights granted by the applicable third-party licenses.
