"""Build assets and collect verbatim license files from installed distributions."""
import importlib.metadata as metadata
import json
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BUILD = ROOT / "build"
BUILD.mkdir(exist_ok=True)
shutil.copy2(ROOT / "desktop/src-tauri/icons/icon.ico", BUILD / "VoicePrompt.ico")
sys.path.insert(0, str(ROOT / "scripts"))
from fetch_rnnoise import fetch  # noqa: E402

noise = fetch()

licenses = BUILD / "licenses"
if licenses.resolve().parent != BUILD.resolve() or licenses.name != "licenses":
    raise RuntimeError("Unexpected license staging directory")
if licenses.exists():
    shutil.rmtree(licenses)
licenses.mkdir(exist_ok=True)
inventory = []
for distribution in metadata.distributions():
    name = distribution.metadata["Name"]
    destination = licenses / name
    destination.mkdir(exist_ok=True)
    texts = []
    for item in distribution.files or []:
        parts = [part.lower() for part in item.parts]
        if any(part in {"licenses", "license", "licences"} for part in parts) or item.name.lower().startswith(("license", "copying", "notice", "copyright")):
            source = distribution.locate_file(item)
            if source.is_file() and source.suffix.lower() not in {".py", ".pyc"}:
                # Retain package-relative directories so notices with equal names coexist.
                target = destination / item
                if ".." in item.parts:
                    continue
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(source, target)
                texts.append(str(item))
    inventory.append({"name": name, "version": distribution.version,
                      "license": distribution.metadata.get("License-Expression") or distribution.metadata.get("License", "See package notices"),
                      "files": texts})
(licenses / "pyrnnoise").mkdir(exist_ok=True)
shutil.copy2(noise / "LICENSE", licenses / "pyrnnoise/LICENSE")
inventory.append({"name": "pyrnnoise (native library only)", "version": "0.4.5", "license": "Apache-2.0; RNNoise BSD-3-Clause", "files": ["LICENSE"]})
(licenses / "inventory.json").write_text(json.dumps(inventory, indent=2), encoding="utf-8")
print(f"Prepared icon and notices for {len(inventory)} installed distributions.")
