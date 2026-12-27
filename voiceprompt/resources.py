"""Best-effort Windows memory measurements, containing no application content."""
import ctypes as c
import sys


def release_loading_memory():
    """Give Windows back the memory that only loading a model needed.

    Called just before the warmup, whose decoding brings back every page that
    dictation uses. So the rest is free for other apps and nothing gets slower.
    """
    if sys.platform != "win32": return
    try:
        kernel=c.WinDLL("kernel32")
        kernel.GetCurrentProcess.restype=c.c_void_p
        kernel.SetProcessWorkingSetSize.argtypes=[c.c_void_p,c.c_size_t,c.c_size_t]
        kernel.SetProcessWorkingSetSize(kernel.GetCurrentProcess(),c.c_size_t(-1),c.c_size_t(-1))
    except (OSError,AttributeError):
        pass  # Only a saving. The model works the same without it.


def make_way(quiet):
    """Let every other app go first, on the processor and on the graphics chip.

    Nothing waits longer unless the computer is busy, and then it is the app in
    front that should stay smooth. A process may always lower itself.
    """
    if sys.platform != "win32": return
    try:
        kernel,graphics=c.WinDLL("kernel32"),c.WinDLL("gdi32")
        kernel.GetCurrentProcess.restype=c.c_void_p
        kernel.SetPriorityClass.argtypes=[c.c_void_p,c.c_ulong]
        kernel.SetPriorityClass(kernel.GetCurrentProcess(),0x4000 if quiet else 0x20)
        change=graphics.D3DKMTSetProcessSchedulingPriorityClass
        change.argtypes=[c.c_void_p,c.c_int]
        change(kernel.GetCurrentProcess(),1 if quiet else 2)
    except (OSError,AttributeError):
        pass  # Only a courtesy.


class Manners:
    """Decides when a speech worker makes way.

    While you talk, a chunk of sound is ready long before the next one, so the
    model can wait its turn. As soon as it falls behind, and from the moment you
    stop, it works at full speed: you are waiting for the text.
    """

    behind=0.4  # seconds of sound

    def __init__(self, change=make_way):
        self.change=change
        self.quiet=False
        self.late=0.0

    def _set(self, quiet):
        if quiet != self.quiet:
            self.quiet=quiet
            self.change(quiet)

    def before(self, command):
        if command == "begin_session":
            self.late=0.0
        elif command != "accept_audio":
            self._set(False)

    def after(self, command, seconds, sound):
        if command == "begin_session":
            self._set(True)
        elif command == "accept_audio":
            self.late=max(0.0,self.late+seconds-len(sound)/16000)
            if self.late > self.behind: self._set(False)
            elif self.late < self.behind/4: self._set(True)


def memory_metrics(worker_pid=None):
    if sys.platform != "win32": return {}
    try:
        class Status(c.Structure):
            _fields_ = [("length",c.c_ulong),("load",c.c_ulong)] + [(name,c.c_ulonglong) for name in ("total","available","page_total","page_available","virtual_total","virtual_available","extended")]
        class Counters(c.Structure):
            _fields_ = [("size",c.c_ulong),("faults",c.c_ulong)] + [(name,c.c_size_t) for name in ("peak","working","paged_peak","paged","nonpaged_peak","nonpaged","pagefile","pagefile_peak","private")]
        kernel,psapi=c.WinDLL("kernel32"),c.WinDLL("psapi")
        kernel.GetCurrentProcess.restype=c.c_void_p
        kernel.OpenProcess.argtypes=[c.c_ulong,c.c_bool,c.c_ulong]
        kernel.OpenProcess.restype=c.c_void_p
        kernel.CloseHandle.argtypes=[c.c_void_p]
        psapi.GetProcessMemoryInfo.argtypes=[c.c_void_p,c.c_void_p,c.c_ulong]
        status=Status();status.length=c.sizeof(status)
        result={}
        if kernel.GlobalMemoryStatusEx(c.byref(status)):
            result.update(available_memory_mb=round(status.available/1024**2,1), memory_load_percent=status.load)
        for name,pid in (("controller",None),("worker",worker_pid)):
            if name == "worker" and pid is None: continue
            if pid is not None and (type(pid) is not int or pid <= 0): continue
            handle=kernel.GetCurrentProcess() if pid is None else kernel.OpenProcess(0x1000,False,pid)
            if not handle: continue
            try:
                counters=Counters(); counters.size=c.sizeof(counters)
                if psapi.GetProcessMemoryInfo(handle,c.byref(counters),counters.size):
                    result[name+"_peak_mb"]=round(counters.peak/1024**2,1)
                    result[name+"_private_mb"]=round(counters.private/1024**2,1)
            finally:
                if pid is not None: kernel.CloseHandle(handle)
        return result
    except (OSError,ValueError,TypeError,AttributeError):
        return {}
