"""Shared single-player startup for the editor and the race checks."""
import os
import re
import subprocess

import psutil

from .evidence import TRACK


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
