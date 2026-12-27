"""Tamil script written with English letters, the way people type it in a chat.

This is not a scholar's transliteration: வணக்கம் becomes vanakkam and ரொம்ப
becomes romba. Text in any other script passes through untouched.
"""
from __future__ import annotations

import re

_VOWELS = {"அ": "a", "ஆ": "aa", "இ": "i", "ஈ": "ee", "உ": "u", "ஊ": "oo", "எ": "e", "ஏ": "e", "ஐ": "ai", "ஒ": "o", "ஓ": "o", "ஔ": "au"}
_SIGNS = {"ா": "aa", "ி": "i", "ீ": "ee", "ு": "u", "ூ": "oo", "ெ": "e", "ே": "e", "ை": "ai", "ொ": "o", "ோ": "o", "ௌ": "au", "்": ""}
_PLAIN = {"ங": "ng", "ஞ": "nj", "ண": "n", "ந": "n", "ம": "m", "ய": "y", "ர": "r", "ல": "l", "வ": "v", "ழ": "zh", "ள": "l", "ன": "n",
          "ஜ": "j", "ஷ": "sh", "ஸ": "s", "ஹ": "h", "ஶ": "s"}
# At the start of a word or doubled, after a nasal, and between vowels.
_HARD = {"க": ("k", "g", "g"), "ச": ("s", "j", "s"), "ட": ("t", "d", "d"), "த": ("th", "dh", "dh"), "ப": ("p", "b", "b"), "ற": ("r", "r", "r")}
_NASAL = frozenset("ங ஞ ண ந ம ன".split())
_JOINED = re.compile("[\u0b80-\u0bff]+")


def _word(match) -> str:
    text = match.group().replace("ொ", "ொ").replace("ோ", "ோ").replace("க்ஷ", "க்ஷ")
    found, i = [], 0
    letters = []  # (consonant or vowel, sign)
    while i < len(text):
        letter = text[i]
        if letter in _VOWELS:
            letters.append((letter, None))
        elif letter in _PLAIN or letter in _HARD:
            if i + 1 < len(text) and text[i + 1] in _SIGNS:
                letters.append((letter, text[i + 1]))
                i += 1
            else:
                letters.append((letter, ""))
        elif letter == "ஃ":
            letters.append(("ஃ", None))
        elif "௦" <= letter <= "௯":
            letters.append((str(ord(letter) - ord("௦")), None))
        i += 1
    for at, (letter, sign) in enumerate(letters):
        before = letters[at - 1] if at else None
        after = letters[at + 1] if at + 1 < len(letters) else None
        closed = before is not None and before[1] == "்"  # The letter before has no vowel.
        if letter in _VOWELS:
            found.append(_VOWELS[letter])
            continue
        if sign is None:
            found.append("" if letter == "ஃ" else letter)
            continue
        if letter in _HARD:
            hard, voiced, middle = _HARD[letter]
            if before is not None and before[0] == "ஃ":
                sound = {"ப": "f", "ஜ": "z"}.get(letter, hard)
            elif sign == "்":
                if letter == "ற" and after and after[0] == "ற":
                    sound = "t"  # ற்ற is said as tr.
                else:
                    sound = {"ச": "", "த": "t"}.get(letter, hard) if after and after[0] == letter else hard
            elif closed and before[0] == letter:
                sound = {"ச": "ch", "ற": "r"}.get(letter, hard)
            elif closed and before[0] in _NASAL:
                sound = "dr" if letter == "ற" else "j" if letter == "ச" else voiced
            elif before is None or closed:
                sound = hard
            else:
                sound = middle
        elif letter == "ங" and sign == "்" and after and after[0] == "க":
            sound = "n"  # ங்க is ng, not ngg.
        elif letter == "ஞ" and sign == "்" and after and after[0] == "ச":
            sound = "n"
        else:
            sound = _PLAIN[letter]
        found.append(sound + ("a" if sign == "" else _SIGNS[sign]))
    word = "".join(found)
    # Long vowels at the end are typed short: enna, not ennaa.
    return re.sub(r"(?<=[a-z]{2})aa$", "a", re.sub(r"(?<=[a-z]{2})ee$", "i", word))


def romanise(text: str) -> str:
    return _JOINED.sub(_word, text)
