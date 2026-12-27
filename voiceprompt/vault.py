"""API keys, kept by Windows Credential Manager for this Windows account only.

A key is never written to settings, logs, history or a backup, and never goes
back to the interface: it can only be saved, replaced, used and removed.
"""
from __future__ import annotations

import ctypes
import os
import re
import sys

_PLACE = "VoicePrompt API key/"
_memory: dict[str, str] = {}  # For tests and for other systems, where nothing is stored.


def _kept_in_memory() -> bool:
    return sys.platform != "win32" or bool(os.environ.get("VOICEPROMPT_ACCEPTANCE_DIR"))


def _api():
    from ctypes import wintypes as w

    class Credential(ctypes.Structure):
        _fields_ = [("Flags", w.DWORD), ("Type", w.DWORD), ("TargetName", w.LPWSTR), ("Comment", w.LPWSTR), ("LastWritten", w.FILETIME),
                    ("CredentialBlobSize", w.DWORD), ("CredentialBlob", ctypes.c_void_p), ("Persist", w.DWORD), ("AttributeCount", w.DWORD),
                    ("Attributes", ctypes.c_void_p), ("TargetAlias", w.LPWSTR), ("UserName", w.LPWSTR)]
    vault = ctypes.WinDLL("advapi32", use_last_error=True)
    vault.CredReadW.argtypes = [w.LPCWSTR, w.DWORD, w.DWORD, ctypes.POINTER(ctypes.POINTER(Credential))]
    vault.CredWriteW.argtypes = [ctypes.POINTER(Credential), w.DWORD]
    vault.CredDeleteW.argtypes = [w.LPCWSTR, w.DWORD, w.DWORD]
    vault.CredFree.argtypes = [ctypes.c_void_p]
    vault.CredFree.restype = None
    return vault, Credential


def clean(key) -> str:
    key = key.strip() if isinstance(key, str) else ""
    if not re.fullmatch(r"[\x21-\x7e]{8,512}", key):
        raise ValueError("That doesn't look like a key. Copy it again from the provider's page.")
    return key


def save(provider: str, key: str) -> None:
    key = clean(key)
    if _kept_in_memory():
        _memory[provider] = key
        return
    vault, Credential = _api()
    data = ctypes.create_string_buffer(key.encode("utf-8"))
    item = Credential(Type=1, TargetName=_PLACE + provider, CredentialBlobSize=len(key.encode("utf-8")),
                      CredentialBlob=ctypes.cast(data, ctypes.c_void_p), Persist=2, UserName="VoicePrompt")
    if not vault.CredWriteW(ctypes.byref(item), 0):
        raise ValueError("Windows could not save the key. Try again.")


def read(provider: str) -> str:
    if _kept_in_memory():
        return _memory.get(provider, "")
    vault, Credential = _api()
    found = ctypes.POINTER(Credential)()
    if not vault.CredReadW(_PLACE + provider, 1, 0, ctypes.byref(found)):
        return ""
    try:
        return ctypes.string_at(found.contents.CredentialBlob, found.contents.CredentialBlobSize).decode("utf-8", "replace")
    finally:
        vault.CredFree(found)


def remove(provider: str) -> None:
    if _kept_in_memory():
        _memory.pop(provider, None)
        return
    vault, _ = _api()
    if not vault.CredDeleteW(_PLACE + provider, 1, 0) and ctypes.get_last_error() != 1168:
        raise ValueError("Windows could not remove the key. Try again.")
