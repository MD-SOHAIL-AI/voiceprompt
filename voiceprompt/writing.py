"""Voice shortcuts and writing styles. Pure text in, text out; the words that
were really said are always kept beside the result."""
from __future__ import annotations

import re
from dataclasses import dataclass

STYLES = ("as_said", "relaxed", "one_line", "polished")
APP_KINDS = ("code", "chat", "email", "other")
_STYLE_NAMES = {"relaxed": "Relaxed", "one_line": "One line", "polished": "Full sentences"}


@dataclass(frozen=True)
class Shaped:
    text: str
    spoken: str = ""  # Empty when nothing was changed.
    changed_by: str = ""


def spoken_key(text: str) -> str:
    """The same key for "My GitHub.", "my github" and "my  github"."""
    return re.sub(r"[\W_]+", " ", text.casefold()).strip()


def find_snippet(text: str, snippets: dict[str, str]) -> str | None:
    """A shortcut counts only when it is everything that was said."""
    if len(text) > 200:
        return None
    said = spoken_key(text)
    return next((phrase for phrase in snippets if said and spoken_key(phrase) == said), None)


def _drop_full_stop(text: str) -> str:
    # An ellipsis, a question mark and "etc." say something. A last full stop does not.
    if text.endswith(".") and not text.endswith("..") and not re.search(r"\b(?:etc|e\.g|i\.e|a\.m|p\.m)\.$", text, re.IGNORECASE):
        return text[:-1]
    return text


def _full_sentences(text: str, english: bool) -> str:
    if english:
        text = re.sub(r"(?<![\w.'’-])i(?=(?:['’](?:m|ll|ve|d))?(?![\w.'’-]))", "I", text)
    paragraphs = []
    for line in text.split("\n"):
        line = re.sub(r"(^|(?<![.\s]\w)(?<!\betc)(?<!\bvs)[.!?]\s+)(['\"“(]*)([^\W\d_])",
                      lambda m: m.group(1) + m.group(2) + m.group(3).upper(), line.strip())
        if line and line[-1].isalnum():
            line += "."
        paragraphs.append(line)
    return "\n".join(paragraphs)


def apply_style(text: str, style: str, *, english: bool = True) -> str:
    text = text.strip()
    if style == "relaxed":
        return _drop_full_stop(text)
    if style == "one_line":
        return _drop_full_stop(re.sub(r"\s*\n\s*", " ", text))
    if style == "polished":
        return _full_sentences(text, english)
    return text


def shape(text: str, settings, *, kind: str = "other", app: str = "") -> Shaped:
    """Turn finished dictation into what should be typed."""
    phrase = find_snippet(text, settings.snippets)
    if phrase is not None:
        return Shaped(settings.snippets[phrase], text, f"Shortcut “{phrase}”")
    style = settings.writing_styles.get(kind, "as_said")
    styled = apply_style(text, style, english=settings.spoken_language == "en")
    if styled == text.strip():
        return Shaped(text)
    return Shaped(styled, text, _STYLE_NAMES[style] + (f" for {app}" if app else ""))


def validate_snippets(value) -> None:
    if not isinstance(value, dict) or len(value) > 100:
        raise ValueError("Use at most 100 voice shortcuts.")
    for phrase, text in value.items():
        if not isinstance(phrase, str) or not isinstance(text, str) or not spoken_key(phrase) or not text.strip():
            raise ValueError("A voice shortcut needs a phrase to say and the text to type.")
        if len(phrase) > 80 or len(text) > 4000:
            raise ValueError("Keep the phrase under 80 characters and its text under 4,000.")


def validate_styles(value) -> None:
    if not isinstance(value, dict) or set(value) != set(APP_KINDS) or any(style not in STYLES for style in value.values()):
        raise ValueError("Choose a supported writing style.")


def load_snippets(value) -> dict[str, str]:
    """Keep what is usable from an edited or older settings file."""
    kept = {}
    for phrase, text in (value.items() if isinstance(value, dict) else ()):
        try:
            validate_snippets({phrase: text})
        except ValueError:
            continue
        kept[phrase] = text
        if len(kept) == 100:
            break
    return kept


def load_styles(value) -> dict[str, str]:
    value = value if isinstance(value, dict) else {}
    return {kind: value.get(kind) if value.get(kind) in STYLES else "as_said" for kind in APP_KINDS}
