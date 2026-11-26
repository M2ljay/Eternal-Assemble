"""Per-application volume on Windows through Core Audio sessions, ctypes only.

What the Volume Mixer's per-application sliders do: IMMDeviceEnumerator ->
every active output device -> IAudioSessionManager2 -> each session's
IAudioSessionControl2 (process, identifiers) and ISimpleAudioVolume (its
level). No native helper, no PowerShell, no console window: only ctypes and
the standard library modules Decky's frozen Windows Python ships (ctypes and
ctypes.wintypes are already used by host.py and windows_identity.py).

The interface layouts follow Eternal-Mix's AppVolumeBridge (Program.cs, same
owner, MIT), which drives the same interfaces from C#. Differences: every
active output device is read, not only the default one, and nothing but
ISimpleAudioVolume is ever written. IAudioEndpointVolume (the system master
volume) is not used at all.

COM objects belong to the thread that made them. Every call goes through
executor(), one thread that joins the multithreaded apartment once and lives
as long as the process.

Off Windows every function answers "nothing there" so that the module imports
on any host (the tests and the Linux build).
"""

import ctypes
import os
import threading
from concurrent.futures import ThreadPoolExecutor
from ctypes import wintypes

WINDOWS = os.name == "nt"

CLSCTX_ALL = 0x17
COINIT_MULTITHREADED = 0x0
E_RENDER = 0
DEVICE_STATE_ACTIVE = 0x1
SESSION_EXPIRED = 2
AUDCLNT_S_NO_SINGLE_PROCESS = 0x0889000D


class GUID(ctypes.Structure):
    _fields_ = [("Data1", ctypes.c_uint32), ("Data2", ctypes.c_uint16), ("Data3", ctypes.c_uint16),
                ("Data4", ctypes.c_ubyte * 8)]


def guid(text):
    """'{XXXXXXXX-XXXX-XXXX-XXXX-XXXXXXXXXXXX}' (braces optional) -> GUID."""
    h = text.strip("{}").replace("-", "")
    if len(h) != 32:
        raise ValueError(text)
    raw = bytes.fromhex(h)
    return GUID(int(h[0:8], 16), int(h[8:12], 16), int(h[12:16], 16), (ctypes.c_ubyte * 8)(*raw[8:]))


CLSID_MMDeviceEnumerator = guid("BCDE0395-E52F-467C-8E3D-C4579291692E")
IID_IMMDeviceEnumerator = guid("A95664D2-9614-4F35-A746-DE8DB63617E6")
IID_IAudioSessionManager2 = guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F")
IID_IAudioSessionControl2 = guid("BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D")
IID_ISimpleAudioVolume = guid("87CE5498-68D6-44E5-9215-6DA47EF883D8")
# Event context of our own volume changes, so that a session listener (ours
# or another mixer's) can tell them apart. "Assemble balance".
EVENT_CONTEXT = guid("4A5E3B1C-0A55-4E6D-B1A1-A5CE0BA1A4CE")

# vtable slots (IUnknown is 0-2)
QUERY_INTERFACE, RELEASE = 0, 2
ENUM_AUDIO_ENDPOINTS = 3                        # IMMDeviceEnumerator
COLLECTION_GET_COUNT, COLLECTION_ITEM = 3, 4    # IMMDeviceCollection
DEVICE_ACTIVATE = 3                             # IMMDevice
GET_SESSION_ENUMERATOR = 5                      # IAudioSessionManager2 (3, 4 are IAudioSessionManager)
SESSIONS_GET_COUNT, SESSIONS_GET_SESSION = 3, 4  # IAudioSessionEnumerator
CONTROL_GET_STATE = 3                           # IAudioSessionControl(2)
CONTROL_GET_SESSION_IDENTIFIER = 12             # IAudioSessionControl2
CONTROL_GET_SESSION_INSTANCE_IDENTIFIER = 13
CONTROL_GET_PROCESS_ID = 14
CONTROL_IS_SYSTEM_SOUNDS_SESSION = 15
VOLUME_SET_MASTER, VOLUME_GET_MASTER = 3, 4     # ISimpleAudioVolume

_executor = None
_executor_lock = threading.Lock()
_ole32 = None
_prototypes = {}


def _com_init():
    global _ole32
    if not WINDOWS:
        return
    _ole32 = ctypes.WinDLL("ole32")
    _ole32.CoInitializeEx.argtypes = [ctypes.c_void_p, wintypes.DWORD]
    _ole32.CoInitializeEx.restype = ctypes.c_long
    _ole32.CoCreateInstance.argtypes = [ctypes.POINTER(GUID), ctypes.c_void_p, wintypes.DWORD,
                                        ctypes.POINTER(GUID), ctypes.POINTER(ctypes.c_void_p)]
    _ole32.CoCreateInstance.restype = ctypes.c_long
    _ole32.CoTaskMemFree.argtypes = [ctypes.c_void_p]
    _ole32.CoTaskMemFree.restype = None
    _ole32.CoInitializeEx(None, COINIT_MULTITHREADED)


def executor():
    """The one thread every call of this module runs on."""
    global _executor
    with _executor_lock:
        if _executor is None:
            _executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="assemble-audio",
                                           initializer=_com_init)
        return _executor


def _vcall(ptr, slot, argtypes, *args):
    """Call method `slot` of the COM interface at address `ptr`; returns the HRESULT."""
    proto = _prototypes.get(argtypes)
    if proto is None:
        proto = _prototypes[argtypes] = ctypes.WINFUNCTYPE(ctypes.c_long, ctypes.c_void_p, *argtypes)
    vtable = ctypes.cast(ctypes.c_void_p(ptr), ctypes.POINTER(ctypes.POINTER(ctypes.c_void_p)))[0]
    return proto(vtable[slot])(ptr, *args)


_OUT = (ctypes.POINTER(ctypes.c_void_p),)


def _release(ptr):
    if ptr:
        _vcall(ptr, RELEASE, ())


def _query(ptr, iid):
    out = ctypes.c_void_p()
    hr = _vcall(ptr, QUERY_INTERFACE, (ctypes.POINTER(GUID),) + _OUT, ctypes.byref(iid), ctypes.byref(out))
    return out.value if hr >= 0 else None


def _string(ptr, slot):
    out = ctypes.c_void_p()
    if _vcall(ptr, slot, _OUT, ctypes.byref(out)) < 0 or not out.value:
        return ""
    try:
        return ctypes.wstring_at(out.value)
    finally:
        _ole32.CoTaskMemFree(out)


def _enumerator():
    if _ole32 is None:
        raise OSError("COM is not initialised on this thread")
    out = ctypes.c_void_p()
    hr = _ole32.CoCreateInstance(ctypes.byref(CLSID_MMDeviceEnumerator), None, CLSCTX_ALL,
                                 ctypes.byref(IID_IMMDeviceEnumerator), ctypes.byref(out))
    if hr < 0 or not out.value:
        raise OSError(f"CoCreateInstance(MMDeviceEnumerator) 0x{hr & 0xffffffff:08x}")
    return out.value


def _devices(enumerator):
    """Addresses of the active output devices (caller releases them)."""
    collection = ctypes.c_void_p()
    hr = _vcall(enumerator, ENUM_AUDIO_ENDPOINTS, (wintypes.UINT, wintypes.DWORD) + _OUT,
                E_RENDER, DEVICE_STATE_ACTIVE, ctypes.byref(collection))
    if hr < 0 or not collection.value:
        return []
    try:
        count = wintypes.UINT()
        if _vcall(collection.value, COLLECTION_GET_COUNT, (ctypes.POINTER(wintypes.UINT),), ctypes.byref(count)) < 0:
            return []
        out = []
        for index in range(count.value):
            device = ctypes.c_void_p()
            if _vcall(collection.value, COLLECTION_ITEM, (wintypes.UINT,) + _OUT, index,
                      ctypes.byref(device)) >= 0 and device.value:
                out.append(device.value)
        return out
    finally:
        _release(collection.value)


def _walk(visit):
    """Call visit(info, volume_ptr) for every live session of every output.
    info: {key, instance, pid, system}. Pointers are released afterwards."""
    enumerator = _enumerator()
    try:
        devices = _devices(enumerator)
        try:
            for device in devices:
                _walk_device(device, visit)
        finally:
            for device in devices:
                _release(device)
    finally:
        _release(enumerator)


def _walk_device(device, visit):
    manager = ctypes.c_void_p()
    hr = _vcall(device, DEVICE_ACTIVATE, (ctypes.POINTER(GUID), wintypes.DWORD, ctypes.c_void_p) + _OUT,
                ctypes.byref(IID_IAudioSessionManager2), CLSCTX_ALL, None, ctypes.byref(manager))
    if hr < 0 or not manager.value:
        return
    try:
        sessions = ctypes.c_void_p()
        if _vcall(manager.value, GET_SESSION_ENUMERATOR, _OUT, ctypes.byref(sessions)) < 0 or not sessions.value:
            return
        try:
            count = ctypes.c_int()
            if _vcall(sessions.value, SESSIONS_GET_COUNT, (ctypes.POINTER(ctypes.c_int),), ctypes.byref(count)) < 0:
                return
            for index in range(count.value):
                control = ctypes.c_void_p()
                if _vcall(sessions.value, SESSIONS_GET_SESSION, (ctypes.c_int,) + _OUT, index,
                          ctypes.byref(control)) < 0 or not control.value:
                    continue
                try:
                    _visit_session(control.value, visit)
                finally:
                    _release(control.value)
        finally:
            _release(sessions.value)
    finally:
        _release(manager.value)


def _visit_session(control, visit):
    control2 = _query(control, IID_IAudioSessionControl2)
    if not control2:
        return
    volume = None
    try:
        state = ctypes.c_int()
        if _vcall(control2, CONTROL_GET_STATE, (ctypes.POINTER(ctypes.c_int),), ctypes.byref(state)) < 0 \
                or state.value == SESSION_EXPIRED:
            return
        pid = wintypes.DWORD()
        hr = _vcall(control2, CONTROL_GET_PROCESS_ID, (ctypes.POINTER(wintypes.DWORD),), ctypes.byref(pid))
        info = {
            "key": _string(control2, CONTROL_GET_SESSION_IDENTIFIER),
            "instance": _string(control2, CONTROL_GET_SESSION_INSTANCE_IDENTIFIER),
            # A session shared by several processes has no single owner: it is
            # nobody's game and nobody's chat.
            "pid": int(pid.value) if hr == 0 else 0,
            "system": _vcall(control2, CONTROL_IS_SYSTEM_SOUNDS_SESSION, ()) == 0,
        }
        volume = _query(control2, IID_ISimpleAudioVolume)
        if volume:
            visit(info, volume)
    finally:
        _release(volume)
        _release(control2)


def _get_level(volume):
    level = ctypes.c_float()
    if _vcall(volume, VOLUME_GET_MASTER, (ctypes.POINTER(ctypes.c_float),), ctypes.byref(level)) < 0:
        return None
    return max(0.0, min(1.0, float(level.value)))


# ── the backend the Controller uses (call through executor()) ───────────────
def probe():
    """(True, "") when sessions can be read and there is an output device."""
    if not WINDOWS:
        return False, "unsupported-host"
    try:
        enumerator = _enumerator()
    except OSError:
        return False, "com-unavailable"
    try:
        devices = _devices(enumerator)
        for device in devices:
            _release(device)
        return (True, "") if devices else (False, "no-output")
    finally:
        _release(enumerator)


def sessions():
    """[{key, instance, pid, system, volume}] for the live sessions of every output."""
    if not WINDOWS:
        return []
    out = []

    def visit(info, volume):
        level = _get_level(volume)
        if level is not None and info["key"] and info["instance"]:
            out.append(dict(info, volume=level))
    _walk(visit)
    return out


def set_levels(writes):
    """Set [(session instance identifier, level 0..1)]; returns how many were set.

    ISimpleAudioVolume only: the application's own slider in the Volume Mixer."""
    if not WINDOWS or not writes:
        return 0
    wanted = {instance: max(0.0, min(1.0, float(level))) for instance, level in writes}
    done = [0]

    def visit(info, volume):
        level = wanted.get(info["instance"])
        if level is None or info["system"]:
            return
        if _vcall(volume, VOLUME_SET_MASTER, (ctypes.c_float, ctypes.POINTER(GUID)), level,
                  ctypes.byref(EVENT_CONTEXT)) >= 0:
            done[0] += 1
    _walk(visit)
    return done[0]


class _ProcessEntry(ctypes.Structure):
    _fields_ = [("size", wintypes.DWORD), ("usage", wintypes.DWORD), ("pid", wintypes.DWORD),
                ("heap", ctypes.c_size_t), ("module", wintypes.DWORD), ("threads", wintypes.DWORD),
                ("parent", wintypes.DWORD), ("priority", wintypes.LONG), ("flags", wintypes.DWORD),
                ("exe", wintypes.WCHAR * 260)]


def processes():
    """{pid: (parent pid, executable name in lower case)} from one Toolhelp snapshot."""
    if not WINDOWS:
        return {}
    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel.CreateToolhelp32Snapshot.argtypes = [wintypes.DWORD, wintypes.DWORD]
    kernel.CreateToolhelp32Snapshot.restype = wintypes.HANDLE
    kernel.Process32FirstW.argtypes = [wintypes.HANDLE, ctypes.POINTER(_ProcessEntry)]
    kernel.Process32NextW.argtypes = [wintypes.HANDLE, ctypes.POINTER(_ProcessEntry)]
    kernel.CloseHandle.argtypes = [wintypes.HANDLE]
    snapshot = kernel.CreateToolhelp32Snapshot(2, 0)  # TH32CS_SNAPPROCESS
    if not snapshot or snapshot == wintypes.HANDLE(-1).value:
        return {}
    out = {}
    try:
        entry = _ProcessEntry()
        entry.size = ctypes.sizeof(entry)
        available = kernel.Process32FirstW(snapshot, ctypes.byref(entry))
        while available:
            out[int(entry.pid)] = (int(entry.parent), entry.exe.lower())
            available = kernel.Process32NextW(snapshot, ctypes.byref(entry))
    finally:
        kernel.CloseHandle(snapshot)
    return out


def foreground_pid():
    """Process of the foreground window, or None."""
    if not WINDOWS:
        return None
    user32 = ctypes.WinDLL("user32")
    user32.GetForegroundWindow.restype = wintypes.HWND
    user32.GetWindowThreadProcessId.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.DWORD)]
    window = user32.GetForegroundWindow()
    if not window:
        return None
    pid = wintypes.DWORD()
    user32.GetWindowThreadProcessId(window, ctypes.byref(pid))
    return int(pid.value) or None
