"""Fetch the one native library that noise suppression needs, verified by hash.

The pyrnnoise package also requires plotting and audio packages that VoicePrompt
never imports. Taking only its library keeps them out of the build environment.
"""
import hashlib
import io
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FOLDER = ROOT / "voiceprompt/native/rnnoise"
WHEEL = ("https://files.pythonhosted.org/packages/20/8d/0e19fbae841a4933c4ba783cf4466dfd24c70305fab9bc0c8674aa19ebc6/"
         "pyrnnoise-0.4.5-py3-none-win_amd64.whl")
WHEEL_SHA256 = "f46015e5a58212d2883bf8e5a2cafb3c6b115176d8039f8340132cb24866b7da"
LIBRARY_SHA256 = "06770aeb8855ef942b5dcdb436f84dfdd5867b716ba4b4c8a2c66ade03197f31"
MEMBERS = {"rnnoise.dll": "pyrnnoise-0.4.5.data/purelib/pyrnnoise/rnnoise.dll",
           "LICENSE": "pyrnnoise-0.4.5.dist-info/licenses/LICENSE"}


def fetch(folder=FOLDER):
    library = folder / "rnnoise.dll"
    if library.is_file() and (folder / "LICENSE").is_file() and hashlib.sha256(library.read_bytes()).hexdigest() == LIBRARY_SHA256:
        return folder
    with urllib.request.urlopen(WHEEL, timeout=60) as source:
        data = source.read()
    if hashlib.sha256(data).hexdigest() != WHEEL_SHA256:
        raise RuntimeError("The RNNoise package differs from the reviewed one. Nothing was installed.")
    folder.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(io.BytesIO(data)) as wheel:
        for name, member in MEMBERS.items():
            (folder / name).write_bytes(wheel.read(member))
    return folder


if __name__ == "__main__":
    print(f"RNNoise is ready in {fetch()}")
