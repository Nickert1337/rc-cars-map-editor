"""Launch RC Cars directly into a single-player debug race, then check the HUD."""
import argparse
import ctypes as c
from ctypes import wintypes as w
from datetime import datetime
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import subprocess
import time

from PIL import ImageGrab
import psutil

from .evidence import TRACK, game_log_evidence, inspect_image, moving, timer_advanced, timer_pixels

from circuits import GAME
REPORTS = Path(__file__).resolve().parent / "runs"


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


def game_window(pid):
    user = c.windll.user32
    found = []

    @c.WINFUNCTYPE(w.BOOL, w.HWND, w.LPARAM)
    def each(hwnd, _):
        owner = w.DWORD()
        user.GetWindowThreadProcessId(hwnd, c.byref(owner))
        if owner.value == pid and user.IsWindowVisible(hwnd):
            name = c.create_unicode_buffer(128)
            user.GetClassNameW(hwnd, name, len(name))
            if name.value == "CRS_GAMES_MAINHWND":
                found.append(hwnd)
        return True

    user.EnumWindows(each, 0)
    return found[0] if found else None


def foreground(hwnd, pid):
    user = c.windll.user32
    return (hwnd and user.GetForegroundWindow() == hwnd and not user.IsIconic(hwnd)
            and game_window(pid) == hwnd)


def throttle(hwnd, pid):
    user = c.windll.user32
    key, scan, extended, release = 0x26, 0x48, 1, 2
    if not foreground(hwnd, pid) or user.GetAsyncKeyState(key) & 0x8000:
        raise RuntimeError("No input sent. The game is in the background or the Up key is already pressed.")
    try:
        user.keybd_event(key, scan, extended, 0)
        for _ in range(16):
            time.sleep(.05)
            if not foreground(hwnd, pid):
                raise RuntimeError("RC Cars lost focus while driving.")
    finally:
        user.keybd_event(key, scan, extended | release, 0)


def read_log(path):
    try:
        return path.read_bytes()
    except (FileNotFoundError, PermissionError):
        return b""


def wait_for_steam_start(exe, script, timeout):
    """Wait for a user-initiated Steam launch. Do not start or activate windows."""
    print("Track ready. Click Play in Steam.", flush=True)
    limit = time.monotonic() + timeout
    while time.monotonic() < limit:
        if script.path.read_bytes() != script.payload:
            raise RuntimeError("The launch script has changed.")
        for proc in psutil.process_iter(["name"]):
            if (proc.info["name"] or "").lower() != "rccars.exe":
                continue
            try:
                if Path(proc.exe()) == exe:
                    return proc
            except psutil.NoSuchProcess:
                continue
        time.sleep(.2)
    raise TimeoutError("Steam launch timed out. Removing the temporary command.")


def observe(args, game, report, out):
    user = c.windll.user32
    user.SetProcessDPIAware()
    user.GetForegroundWindow.restype = w.HWND
    exe, log = game / "RCCars.exe", game / "game_dbg.log"
    scene = game / "RCCarsDB" / (args.track.lower() + ".sb")
    report["scene_sha256"] = sha256(scene.read_bytes()).hexdigest()
    watch = getattr(args, "watch", False)
    script = MapFile(game / "debug.gm", args.track, watch)
    before = read_log(log)
    started = time.monotonic()
    try:
        if not args.launch and not watch:
            if not args.pid:
                running = [p.pid for p in psutil.process_iter(["name"]) if (p.info["name"] or "").lower() == "rccars.exe"]
                if len(running)!=1:
                    raise RuntimeError("Expected one RC Cars session. Start a debug race or specify a PID.")
                args.pid=running[0]
            process = psutil.Process(args.pid)
            if Path(process.exe()) != exe:
                raise RuntimeError("The PID does not match this RC Cars installation.")
        else:
            if any((p.info["name"] or "").lower() == "rccars.exe" for p in psutil.process_iter(["name"])):
                raise RuntimeError("Exit the current RC Cars session using Quit first.")
            script.create()
            if watch:
                process = wait_for_steam_start(exe,script,args.timeout)
                started = time.monotonic()
            else:
                env = dict(os.environ, SteamAppId="289460", SteamGameId="289460", __COMPAT_LAYER="HIGHDPIAWARE")
                startup = subprocess.STARTUPINFO()
                startup.dwFlags |= subprocess.STARTF_USESHOWWINDOW
                startup.wShowWindow = 4  # SW_SHOWNOACTIVATE
                process = psutil.Popen([str(exe), "-dev", "-debug=5"], cwd=game, env=env, startupinfo=startup)
        report["pid"] = process.pid
        print(f"RC Cars PID {process.pid}  {args.track}", flush=True)
        first = previous_clock = hud_started = None
        consecutive = timer_ticks = 0
        while time.monotonic() - started < args.timeout:
            if not process.is_running():
                raise RuntimeError("Game exited before verification completed.")
            raw = read_log(log)
            if args.pid:
                fresh = bool(raw) and log.stat().st_mtime >= process.create_time()-1
            else:
                fresh = bool(raw) and raw != before
            if fresh:
                text = raw.decode("cp1252", errors="replace")
                track, ready = game_log_evidence(text)
                report.update(log_track=track, interface_ready=ready)
                if ready:
                    script.remove()
                    if track != args.track.lower():
                        raise RuntimeError(f"Unexpected track in log ({track})")
                if "CoCreateInstance(&CLSID_DirectPlay8Peer) failed" in text:
                    raise RuntimeError("DirectPlay failed to start. Check NET_Init.")
            hwnd = game_window(process.pid)
            if hwnd:
                report["minimized"] = bool(user.IsIconic(hwnd))
            if hwnd and report.get("interface_ready") and args.drive and not foreground(hwnd, process.pid):
                report["drive"] = "skipped_no_focus"
                raise RuntimeError("Drive test skipped. RC Cars is in the background.")
            if hwnd and report.get("interface_ready") and not user.IsIconic(hwnd):
                try:
                    frame = ImageGrab.grab(window=hwnd)
                except OSError:
                    time.sleep(.15)
                    continue
                state, center = inspect_image(frame)
                report.update(window_size=frame.size, screen=state)
                consecutive = consecutive + 1 if state == "race" and frame.size == (1920,1080) else 0
                if consecutive == 1:
                    hud_started = time.monotonic()
                    previous_clock = None
                    timer_ticks = 0
                clock = timer_pixels(frame)
                ticking = timer_advanced(previous_clock,clock)
                timer_ticks += int(ticking)
                previous_clock = clock
                if consecutive >= 2:
                    if first is None:
                        if not args.drive:
                            if not ticking:
                                continue
                            report["timer_advanced"]=True
                            frame.save(out/"start.png")
                            return
                        if ticking and timer_ticks >= 2 and time.monotonic()-hud_started >= 4:
                            report["timer_advanced"] = True
                            first = center
                            frame.save(out/"start.png")
                            throttle(hwnd, process.pid)
                            report["input"] = "Up 0.8 s"
                    elif moving(first, center):
                        frame.save(out/"after.png")
                        report["view_changed"] = True
                        return
            time.sleep(.22)
        if first is not None:
            raise TimeoutError("No clear movement after accelerating.")
        if args.drive and consecutive >= 2:
            raise TimeoutError("Drive test skipped. Could not confirm a running race clock.")
        raise TimeoutError("Timed out waiting for a Full HD race. Check the game window, HUD and log.")
    finally:
        script.remove()
        raw = read_log(log)
        if raw and (args.pid or raw != before):
            (out/"game-tail.log").write_bytes(b"\n".join(raw.splitlines()[-80:]))
        report["seconds"] = round(time.monotonic()-started, 2)


def main():
    parser = argparse.ArgumentParser(description="Check an existing RC Cars debug race without changing focus.")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--watch", action="store_true", help="Wait for the user to start the next race through Steam")
    mode.add_argument("--launch", action="store_true", help="Start a new debug race via RCCars.exe")
    parser.add_argument("--track", default="Beach_1")
    mode.add_argument("--pid", type=int, help="Check the current debug race for this PID")
    parser.add_argument("--timeout", type=float, default=45)
    parser.add_argument("--drive", action="store_true", help="Accelerate briefly and check for visible movement")
    args = parser.parse_args()
    if not re.fullmatch(TRACK,args.track,re.I) or not 1 <= args.timeout <= 300:
        parser.error("Choose a valid track and a timeout between 1 and 300 seconds.")
    if args.pid is not None and args.pid <= 0:
        parser.error("PID must be positive.")
    args.track = args.track.capitalize()
    out = REPORTS / datetime.now().strftime("%Y%m%d-%H%M%S-%f")
    out.mkdir(parents=True)
    report = dict(track=args.track, passed=False)
    try:
        observe(args,GAME,report,out)
        report["passed"] = True
    except Exception as exc:
        report["error"] = str(exc)
    finally:
        (out/"result.json").write_text(json.dumps(report,indent=2),encoding="utf-8")
        print(out, json.dumps(report),flush=True)
    return 0 if report["passed"] else 1


if __name__=="__main__":
    raise SystemExit(main())
