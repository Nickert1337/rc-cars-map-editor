"""Shared single-player startup for the editor and the race checks."""
import os
import re
import subprocess

import psutil

TRACK = r"(?:beach_[1-4]|country_[1-4]|urban_[12])"


class MapFile:
    """Exclusive creation. Never replace or delete an existing or changed script."""
    def __init__(self, path, track, watch=False):
        if not re.fullmatch(TRACK, track, re.I):
            raise ValueError("Unknown track")
        self.path = path
        self.payload = ("Map " + track + "\r\n").encode("ascii")
        if watch:
            self.payload += b"# RCCars E2E Steam\r\n"
        self.identity = None

    def create(self):
        with self.path.open("xb") as file:
            file.write(self.payload)
        self.identity = self.path.stat()

    def remove(self):
        if self.identity is None:
            return
        try:
            stat = self.path.stat()
            if (not os.path.samestat(stat, self.identity) or stat.st_mtime_ns != self.identity.st_mtime_ns
                    or self.path.read_bytes() != self.payload):
                raise RuntimeError("Leaving debug.gm in place because another process changed it.")
            self.path.unlink()
        except FileNotFoundError:
            pass
        finally:
            self.identity = None


def start_game(game, *, minimized=False):
    env = dict(os.environ, SteamAppId="289460", SteamGameId="289460", __COMPAT_LAYER="HIGHDPIAWARE")
    startup = subprocess.STARTUPINFO()
    startup.dwFlags |= subprocess.STARTF_USESHOWWINDOW
    startup.wShowWindow = 7 if minimized else 4  # SW_SHOWMINNOACTIVE / SW_SHOWNOACTIVATE
    return psutil.Popen([str(game / "RCCars.exe"), "-dev", "-debug=5"],
                        cwd=game, env=env, startupinfo=startup)


def game_exception(pid):
    """Read only the launched game's standard error dialog, without activating it."""
    import ctypes as c
    from ctypes import wintypes as w

    if not isinstance(pid, int) or os.name != "nt":
        return None
    user = c.windll.user32
    callback = c.WINFUNCTYPE(w.BOOL, w.HWND, w.LPARAM)
    labels = []

    @callback
    def read_label(hwnd, _):
        text = c.create_unicode_buffer(96)
        # WM_GETTEXT, with a short timeout in case the error window is hung.
        if user.SendMessageTimeoutW(w.HWND(hwnd), 13, len(text), text, 2, 40, None):
            labels.append(text.value.strip())
        return True

    @callback
    def inspect(hwnd, _):
        owner = w.DWORD()
        user.GetWindowThreadProcessId(w.HWND(hwnd), c.byref(owner))
        if owner.value == pid and user.IsWindowVisible(w.HWND(hwnd)):
            kind = c.create_unicode_buffer(32)
            user.GetClassNameW(w.HWND(hwnd), kind, len(kind))
            if kind.value == "#32770":
                user.EnumChildWindows(w.HWND(hwnd), read_label, 0)
        return True

    user.EnumWindows(inspect, 0)
    return exception_message(labels)


def exception_message(labels):
    if "Access violation" not in labels:
        return None
    address = next((s for s in labels if re.fullmatch(r"0x[0-9a-f]{8}", s, re.I)), None)
    return "RC Cars reported an access violation" + (f" at {address}." if address else ".")
