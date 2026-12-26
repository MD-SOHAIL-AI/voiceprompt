from __future__ import annotations

import re


def apply_replacements(text: str, replacements: dict[str, str]) -> str:
    cleaned = text
    for source, target in replacements.items():
        words = source.split()
        if not words:
            continue
        # Not \b: it never matches after the symbols in terms such as "C++".
        pattern = r"[^\S\n]+".join(re.escape(word) for word in words)
        # A function, because backslashes in a plain replacement are escapes.
        cleaned = re.sub(rf"(?<!\w){pattern}(?!\w)", lambda _, target=target: target, cleaned, flags=re.IGNORECASE)
    return cleaned.strip()
