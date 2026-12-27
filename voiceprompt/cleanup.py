"""Tidy a finished transcript. Pure text in, text out; nothing leaves the PC."""
from __future__ import annotations

import re

from voiceprompt.replacements import apply_replacements

# English only: "um" is an ordinary word in German and Portuguese.
_FILLER = re.compile(
    r"(,?\s*)(?<![\w'’-])(?:u+m+|u+h+m*|e+r+m+|h+m+)(?![\w'’-])([,.!?…]*)", re.IGNORECASE,
)
_BREAK = re.compile(r",?\s*\bnew[ -]?(line|paragraph)\b[,.!?]*\s*", re.IGNORECASE)
_SENTENCE_END = (".", "!", "?", "…", "\n")


def _capitalised(text: str) -> str:
    return text[:1].upper() + text[1:]


def remove_fillers(text: str) -> str:
    """Drop hesitations and the commas a recogniser puts around them."""
    kept, position, sentence_start = [], 0, True
    for match in _FILLER.finditer(text):
        chunk = text[position:match.start()]
        if chunk:
            kept.append(_capitalised(chunk.lstrip()) if sentence_start and position else chunk)
        before = "".join(kept).rstrip()
        sentence_start = not before or before.endswith(_SENTENCE_END)
        position = match.end()
        ending = match.group(2).replace(",", "")
        if sentence_start:
            # The space that led into the hesitation still separates sentences.
            if before and not kept[-1][-1:].isspace():
                kept.append(match.group(1).lstrip(",") or " ")
        elif ending:
            kept.append(ending)
            sentence_start = True
            if position < len(text):
                kept.append(" ")
    if not position:
        return text
    rest = text[position:]
    kept.append(_capitalised(rest.lstrip()) if sentence_start else rest)
    return "".join(kept).strip()


def spoken_breaks(text: str) -> str:
    """Turn the spoken words "new line" and "new paragraph" into breaks."""
    pieces = _BREAK.split(text)
    result = pieces[0]
    for kind, following in zip(pieces[1::2], pieces[2::2]):
        result = result.rstrip(" ") + ("\n\n" if kind.lower() == "paragraph" else "\n") + _capitalised(following)
    return result.strip()


def clean_transcript(text: str, settings) -> str:
    if settings.remove_fillers and settings.spoken_language == "en":
        text = remove_fillers(text)
    if settings.spoken_line_breaks:
        text = spoken_breaks(text)
    # The person's own dictionary has the last word.
    return apply_replacements(text, settings.replacements)
