from __future__ import annotations

import json
import os
import re
import shutil
from dataclasses import asdict, dataclass, field, replace
from pathlib import Path
from typing import Any

from platformdirs import user_config_dir

from voiceprompt import keys
from voiceprompt.cloud import LANGUAGES, PROVIDERS, allowed
from voiceprompt.sounds import PACKS
from voiceprompt.writing import APP_KINDS, load_snippets, load_styles, validate_snippets, validate_styles


APP_NAME = "VoicePrompt"


DEFAULT_REPLACEMENTS = {
    "chat g p t": "ChatGPT",
    "g mini": "Gemini",
}

UNSAFE_LEGACY_REPLACEMENTS = {
    "cloud": "claude",
    "god": "claude",
}

BALANCED_MODEL = "Systran/faster-distil-whisper-small.en"
BACKENDS = ("whisper", "nemotron", "cohere", "compact", "parakeet", "moonshine")
ENGLISH_BACKENDS = frozenset(BACKENDS) - {"whisper"}
IDLE_UNLOAD_MINUTES = (0, 5, 15, 30, 60)  # 0 keeps the model loaded.


@dataclass
class Settings:
    config_version: int = 8
    selected_model_id: str = "whisper-base-en"
    onboarding_completed: bool = False
    backend: str = "whisper"
    nemotron_device: str = "vulkan"
    streaming_model: str = "tiny"
    cpu_threads: int = 4
    microphone: str = ""
    capture_mode: str = "auto"
    noise_suppression: bool = False
    hotkey: str = "right_ctrl"
    # Off until the person chooses a key. Older versions ignore these two as well.
    repaste_hotkey: str = ""
    undo_hotkey: str = ""
    model: str = "base.en"
    language: str = "en"
    device: str = "cpu"
    compute_type: str = "int8"
    beam_size: int = 3
    preload_model: bool = True
    idle_unload_minutes: int = 15
    paste_injection: bool = True
    remove_fillers: bool = False
    spoken_line_breaks: bool = False
    preserve_clipboard: bool = True
    startup_on_boot: bool = False
    vad_filter: bool = True
    whisper_phrase_decoding: bool = False
    max_history: int = 50
    recording_mode: str = "ptt"
    sound_feedback: bool = True
    sound_pack: str = PACKS[0]
    win_sounds: bool = True  # When the words land. Follows sound_feedback.
    pill_position_x: int = -1
    pill_position_y: int = -1
    replacements: dict[str, str] = field(default_factory=lambda: dict(DEFAULT_REPLACEMENTS))
    # Older versions ignore these two, so settings stay readable after a step back.
    snippets: dict[str, str] = field(default_factory=dict)
    writing_styles: dict[str, str] = field(default_factory=lambda: dict.fromkeys(APP_KINDS, "as_said"))
    # Speech recognition by a cloud service. Off until the person chooses one and
    # agrees to send recordings there. The keys themselves are never in here.
    speech_source: str = "local"
    cloud_provider: str = "deepgram"
    cloud_language: str = "en"
    tanglish_style: str = "latin"
    azure_resource: str = ""
    cloud_agreed: dict[str, bool] = field(default_factory=dict)
    cloud_models: dict[str, str] = field(default_factory=dict)
    cloud_limits: dict[str, int] = field(default_factory=dict)
    # Prompt mode and editing by voice send text to Gemini. Both are off at first.
    prompt_mode: bool = False
    prompt_hotkey: str = ""
    edit_hotkey: str = ""

    @property
    def spoken_language(self) -> str:
        """The language that text rules may count on."""
        return self.language if self.speech_source == "local" else self.cloud_language


def config_dir() -> Path:
    acceptance = os.environ.get("VOICEPROMPT_ACCEPTANCE_DIR")
    if acceptance:
        path = Path(acceptance)
        if not path.is_absolute():
            raise ValueError("The isolated acceptance directory must be absolute.")
        path.mkdir(parents=True, exist_ok=True)
        return path
    path = Path(user_config_dir(APP_NAME, appauthor=False))
    path.mkdir(parents=True, exist_ok=True)
    # The early public build used a spaced application name. Copy its files,
    # retaining the originals, only when this profile has no corresponding file.
    legacy = Path(user_config_dir("Voice Prompt", appauthor=False))
    if legacy != path and legacy.is_dir():
        for name in ("config.json", "history.json"):
            source, destination = legacy / name, path / name
            if source.is_file() and not destination.exists():
                shutil.copy2(source, destination)
    return path


def config_path() -> Path:
    return config_dir() / "config.json"


def history_path() -> Path:
    return config_dir() / "history.json"


def load_settings(path: Path | None = None, *, migration_backup=True) -> Settings:
    path = path or config_path()
    if not path.exists():
        settings = Settings()
        save_settings(settings)
        return settings

    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise ValueError("VoicePrompt could not read its settings. Your original file has been kept; restore a backup or repair config.json.") from exc
    if not isinstance(data, dict):
        raise ValueError("VoicePrompt settings must be an object. Your original file has been kept.")
    version = data.get("config_version", 0)
    if type(version) is not int or not 0 <= version <= 8:
        raise ValueError("These settings need a newer version of VoicePrompt. Your data has been kept.")
    if version < 8 and migration_backup:
        backup = path.with_suffix(f".v{version}.bak")
        if not backup.exists():
            shutil.copy2(path, backup)

    allowed = Settings.__dataclass_fields__.keys()
    values: dict[str, Any] = {key: value for key, value in data.items() if key in allowed}
    defaults = asdict(Settings())
    for key in list(values):
        if isinstance(defaults[key], bool) and type(values[key]) is not bool:
            values[key] = defaults[key]
        elif isinstance(defaults[key], str) and not isinstance(values[key], str):
            values[key] = defaults[key]
    settings = Settings(**values)
    settings.onboarding_completed = data.get("onboarding_completed", True) is True
    if not isinstance(settings.sound_feedback, bool):
        settings.sound_feedback = True
    if settings.sound_pack not in PACKS:
        settings.sound_pack = PACKS[0]
    settings.config_version = 8
    if keys.objection("hotkey", settings.hotkey, {}):
        settings.hotkey = keys.DEFAULT
    for role in list(keys.ROLES)[1:]:
        chosen = {name: getattr(settings, name) for name in keys.ROLES}
        if chosen[role] and keys.objection(role, chosen[role], chosen):
            setattr(settings, role, "")
    load_cloud(settings)
    if settings.recording_mode not in {"ptt", "toggle"}:
        settings.recording_mode = "ptt"
    try:
        settings.max_history = max(0, min(500, int(settings.max_history)))
    except (TypeError, ValueError):
        settings.max_history = 50
    if settings.backend not in BACKENDS:
        settings.backend = "whisper"
    if type(settings.idle_unload_minutes) is not int or settings.idle_unload_minutes not in IDLE_UNLOAD_MINUTES:
        settings.idle_unload_minutes = 15
    if settings.nemotron_device not in {"vulkan", "cpu"}:
        settings.nemotron_device = "vulkan"
    if settings.streaming_model not in {"small", "tiny"}:
        settings.streaming_model = "tiny"
    if settings.capture_mode not in {"auto", "wasapi", "mme"}:
        settings.capture_mode = "auto"
    try:
        settings.cpu_threads = max(1, min(12, int(settings.cpu_threads)))
    except (TypeError, ValueError):
        settings.cpu_threads = 4
    settings.microphone = str(settings.microphone or "")
    if settings.backend in ENGLISH_BACKENDS:
        settings.language = "en"
    normalized_replacements = {
        str(source).strip(): str(target).strip()
        for source, target in (settings.replacements if isinstance(settings.replacements, dict) else DEFAULT_REPLACEMENTS).items()
        if str(source).strip() and str(target).strip()
    }
    normalized_replacements = {
        source: target
        for source, target in normalized_replacements.items()
        if UNSAFE_LEGACY_REPLACEMENTS.get(source.casefold()) != target.casefold()
    }
    if version < 8 or "replacements" not in data:
        # Only once. Adding these on every start brought deleted entries back.
        for source, target in DEFAULT_REPLACEMENTS.items():
            normalized_replacements.setdefault(source, target)
    settings.replacements = normalized_replacements
    settings.snippets = load_snippets(settings.snippets)
    settings.writing_styles = load_styles(settings.writing_styles)
    if 'selected_model_id' not in data:
        settings.selected_model_id = legacy_model_id(settings)
    return validate_settings(settings, {})


def recover_settings(*, use_backup=True):
    """Explicit recovery keeps the damaged file and never reads provider keys."""
    import uuid
    path = config_path()
    settings = None
    if use_backup:
        for backup in sorted(path.parent.glob("config.v*.bak"), key=lambda item: item.stat().st_mtime, reverse=True):
            try:
                settings = load_settings(backup, migration_backup=False)
                break
            except (ValueError, OSError, TypeError):
                continue
        if settings is None:
            raise ValueError("No compatible settings backup was found. You can start with defaults; the original file will be kept.")
    else:
        settings = Settings()
    if path.exists():
        shutil.copy2(path, path.with_name("config.unreadable." + uuid.uuid4().hex + ".json"))
    save_settings(settings)


def save_settings(settings: Settings) -> None:
    validate_settings(settings, {})
    path = config_path()
    temporary = path.with_suffix(".tmp")
    temporary.write_text(json.dumps(asdict(settings), indent=2, allow_nan=False), encoding="utf-8")
    temporary.replace(path)


def cloud_problem(settings: Settings) -> str:
    """What is wrong with the choices for cloud speech, or an empty string."""
    if settings.cloud_provider not in PROVIDERS or settings.cloud_language not in LANGUAGES or settings.tanglish_style not in {"latin", "tamil"}:
        return "Choose a supported cloud provider and language."
    if not isinstance(settings.cloud_agreed, dict) or any(name not in {*PROVIDERS, "prompts"} or type(value) is not bool for name, value in settings.cloud_agreed.items()):
        return "Choose a supported cloud provider."
    if not isinstance(settings.cloud_models, dict) or any(name not in {*PROVIDERS, "prompts"} or not isinstance(value, str) or not re.fullmatch(r"[\w.:/-]{1,80}", value)
                                                          for name, value in settings.cloud_models.items()):
        return "A model name has letters, numbers, dots and dashes."
    units = {f"{name}:{unit}" for name in PROVIDERS for unit in ("requests", "tokens", "seconds")}
    if not isinstance(settings.cloud_limits, dict) or any(name not in units or type(value) is not int or not 0 < value <= 10**9 for name, value in settings.cloud_limits.items()):
        return "A daily limit is a whole number above zero."
    if settings.speech_source not in {"local", "cloud"}:
        return "Choose where speech is recognized."
    if settings.speech_source == "cloud":
        if not settings.cloud_agreed.get(settings.cloud_provider):
            return f"Agree to send recordings to {PROVIDERS[settings.cloud_provider].name} first."
        if not allowed(settings.cloud_provider, settings.cloud_language):
            return f"{PROVIDERS[settings.cloud_provider].name} can't write this language. Choose another provider."
    if settings.prompt_mode and not settings.cloud_agreed.get("prompts"):
        return "Agree to send text to Google first."
    return ""


def load_cloud(settings: Settings) -> None:
    """Keep what is usable. Anything unclear goes back to the local model."""
    usual = Settings()
    for name in ("cloud_agreed", "cloud_models", "cloud_limits"):
        kept = {}
        for key, value in (getattr(settings, name).items() if isinstance(getattr(settings, name), dict) else ()):
            if not cloud_problem(replace(usual, **{name: {key: value}})):
                kept[key] = value
        setattr(settings, name, kept)
    for name in ("cloud_provider", "cloud_language", "tanglish_style"):
        if cloud_problem(replace(usual, **{name: getattr(settings, name)})):
            setattr(settings, name, getattr(usual, name))
    if cloud_problem(settings):
        settings.speech_source, settings.prompt_mode = "local", settings.prompt_mode and bool(settings.cloud_agreed.get("prompts"))


def validate_settings(settings: Settings, updates: dict) -> Settings:
    if not isinstance(updates, dict) or set(updates) - set(asdict(Settings())):
        raise ValueError("Unsupported setting.")
    result = replace(settings, **updates)
    if 'selected_model_id' not in updates and any(key in updates for key in ('backend', 'model', 'streaming_model')):
        result.selected_model_id = legacy_model_id(result)
    for name, default in asdict(Settings()).items():
        value = getattr(result, name)
        if isinstance(default, bool) and type(value) is not bool:
            raise ValueError(f"{name} must be enabled or disabled.")
        if isinstance(default, str) and (not isinstance(value, str) or len(value) > 512):
            raise ValueError(f"Invalid value for {name}.")
    choices = {
        "backend": set(BACKENDS),
        "capture_mode": {"auto", "wasapi", "mme"}, "recording_mode": {"ptt", "toggle"},
        "sound_pack": set(PACKS), "nemotron_device": {"cpu", "vulkan"}, "streaming_model": {"tiny", "small"},
        "device": {"cpu", "cuda", "auto"}, "compute_type": {"int8", "float16", "float32", "int8_float16", "auto"},
    }
    for name, allowed in choices.items():
        if getattr(result, name) not in allowed:
            raise ValueError(f"Choose a supported {name.replace('_', ' ')}.")
    chosen = {role: getattr(result, role) for role in keys.ROLES}
    for role, name in chosen.items():
        problem = keys.objection(role, name, chosen) if name or role == "hotkey" else ""
        if problem:
            raise ValueError(problem)
    if type(result.idle_unload_minutes) is not int or result.idle_unload_minutes not in IDLE_UNLOAD_MINUTES:
        raise ValueError("Choose a supported time for freeing model memory.")
    for name, low, high in (("config_version", 8, 8), ("cpu_threads", 1, 12), ("beam_size", 1, 10),
                             ("max_history", 0, 500), ("pill_position_x", -100000, 100000), ("pill_position_y", -100000, 100000)):
        value = getattr(result, name)
        if type(value) is not int or not low <= value <= high:
            raise ValueError(f"{name.replace('_', ' ')} must be {low}–{high}.")
    if not isinstance(result.replacements, dict) or len(result.replacements) > 500:
        raise ValueError("Use at most 500 dictionary entries.")
    if any(not isinstance(k, str) or not isinstance(v, str) or not k.strip() or not v.strip() or max(len(k), len(v)) > 240 for k, v in result.replacements.items()):
        raise ValueError("Dictionary entries need a source and replacement of at most 240 characters.")
    problem = cloud_problem(result)
    if problem:
        raise ValueError(problem)
    validate_snippets(result.snippets)
    validate_styles(result.writing_styles)
    if len(json.dumps(asdict(result), ensure_ascii=False).encode("utf-8")) > 128000:
        raise ValueError("Settings exceed the safe storage size. Shorten the dictionary or the voice shortcuts.")
    return result


def legacy_model_id(settings):
    if settings.backend == 'nemotron':
        return 'nemotron-q8'
    if settings.backend == 'cohere':
        return 'cohere-nano-q4'
    if settings.backend == 'compact':
        return 'parakeet-110m-q8'
    if settings.backend == 'parakeet':
        return 'parakeet-v2-int8'
    if settings.backend == 'moonshine':
        return 'moonshine-' + settings.streaming_model
    return {'base.en': 'whisper-base-en', 'tiny.en': 'whisper-tiny-en', 'small': 'whisper-small',
            BALANCED_MODEL: 'whisper-distil-small-en'}.get(settings.model, 'legacy')
