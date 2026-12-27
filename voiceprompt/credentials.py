"""Retire credentials belonging to the removed cloud-cleanup feature."""
import os


def _saved(service, usernames):
    """Whether Windows holds one of these entries, without loading the keyring
    package. It is never needed again once the old entries are gone."""
    import ctypes

    vault = ctypes.WinDLL("advapi32", use_last_error=True)
    vault.CredReadW.argtypes = [ctypes.c_wchar_p, ctypes.c_uint32, ctypes.c_uint32, ctypes.POINTER(ctypes.c_void_p)]
    vault.CredFree.argtypes = [ctypes.c_void_p]
    for target in (service, *(f"{name}@{service}" for name in usernames)):
        credential = ctypes.c_void_p()
        if vault.CredReadW(target, 1, 0, ctypes.byref(credential)):
            vault.CredFree(credential)
            return True
        if ctypes.get_last_error() != 1168:  # Anything but "not found".
            return True
    return False


def _backend():
    from keyring.backends.Windows import WinVaultKeyring
    return WinVaultKeyring()


def retire_cloud_credentials() -> str:
    if os.name != "nt" or os.environ.get("VOICEPROMPT_ACCEPTANCE_DIR"):
        return ""
    providers = ("gemini", "openrouter")
    try:
        if not _saved("VoicePrompt.Cleanup", providers):
            return ""
        vault = _backend()
        for provider in providers:
            if vault.get_password("VoicePrompt.Cleanup", provider):
                vault.delete_password("VoicePrompt.Cleanup", provider)
        return ""
    except Exception:
        return "Old cloud credentials could not be removed. Retry removal in Settings. Dictation remains local."
