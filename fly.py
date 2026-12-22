"""Local editor server. Only explicit same-origin commands can change a track."""
import json
import os
from pathlib import Path
import secrets
import subprocess
import sys
import time
import threading
import webbrowser
from contextlib import ExitStack
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from circuits import GAME, JOURNAL, ROOT, Track, activate, catalog, check, ensure_idle, restore
from e2e.launch import MapFile, game_exception, start_game
from city_export import install_city, install_city_start
from terrain import World, digest
from surfaces import CITY_MATERIALS, canal_materials, city_materials, people_buffer, surface_buffer


def editor_command(exe, url):
    # Reusing a running Chrome process inherits its WebGL backend, including
    # software-only profiles. Keep this editor independent of personal settings.
    root = Path(os.environ.get("LOCALAPPDATA") or Path.home()) / "RC Cars Map Editor"
    profile = root / (exe.stem + "-profile")
    return [str(exe), f"--user-data-dir={profile}", "--no-first-run",
            "--no-default-browser-check", "--enable-gpu", "--use-angle=d3d11", "--app="+url]


def open_editor(url):
    """Use a separate 3D window. Respect the system default for all other links."""
    for browser in ("Google/Chrome/Application/chrome.exe", "Microsoft/Edge/Application/msedge.exe"):
        for folder in ("ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA"):
            directory = os.environ.get(folder)
            if not directory:
                continue
            exe = Path(directory)/browser
            if exe.is_file():
                try:
                    subprocess.Popen(editor_command(exe, url), close_fds=True)
                    return
                except OSError:
                    continue
    webbrowser.open(url)


class Session:
    def __init__(self, maps, journal):
        self.maps = maps
        self.journal = journal
        self.start_journal = journal.with_suffix('.start.json')
        self.watcher = None
        self.quick_thread = None
        self.quick_error = None
        self.quick_pid = None
        self.journal_info = None
        self.lock = threading.Lock()

    def status(self):
        active = before = city = None
        if self.journal.exists():
            stat = self.journal.stat()
            signature = (stat.st_ino, stat.st_mtime_ns, stat.st_size)
            if not self.journal_info or signature != self.journal_info[0]:
                journal = json.loads(self.journal.read_text(encoding="utf-8"))
                self.journal_info = signature, journal["track"], journal["before"], journal.get("city")
            _, active, before, city = self.journal_info
        else:
            self.journal_info = None
        test = self.quick_error
        running = self.quick_thread is not None
        if running:
            test = ("Open RC Cars from the taskbar. Quit to restore Player." if self.start_journal.exists()
                    else "Open RC Cars from the taskbar. Quit to restore.")
            if not self.quick_error and self.quick_pid:
                self.quick_error = game_exception(self.quick_pid)
            if self.quick_error:
                test = self.quick_error + " Close the game to restore."
        if self.watcher:
            result = self.watcher.poll()
            running = result is None
            if result is None:
                test = "Click Play in Steam" if (GAME/"debug.gm").exists() else "Waiting for race"
            elif result == 3:
                test = "Steam timed out. RC Cars was not detected within 120 seconds."
            else:
                test = "Race confirmed" if result == 0 else "Test failed. See e2e/runs."
        return dict(active=active, before=before, city=city, test=test, watching=running,
                    quick=self.quick_thread is not None)

    def start_installed_city(self, key, state, request):
        """Keep the export installed. Prepare the start and any legacy icons for one race."""
        path = self.maps[key]
        check(key == "Urban_2" and state["active"] == path.name and state["city"]
              and state["city"] == request.get("installed"), "The installed City track changed.")
        ensure_idle()
        if self.start_journal.exists():
            restore([path], self.start_journal)
        installed = json.loads(self.journal.read_text(encoding="utf-8"))
        track = Track(path, False)
        check(track.digest == installed["after"], "Installed City scene changed. Launch canceled.")
        first = next(n for n in track.route if track.types[n] == "Gate")
        x, y, z, yaw = track.values[first]
        # City gates are 0.08 above the surface. The Player pivot is at 0.48.
        track.values["Player"] = (x, y + .4, z, yaw)
        track.validate("Player", track.values["Player"])
        self.launch(key, track, None, self.start_journal)

    def quick_test(self, key, request, city=None):
        path = self.maps[key]
        spawn = request["spawn"]
        check(isinstance(spawn, list), "Invalid start position")
        if city is None:
            track = Track(path, False)
            track.load(request["project"])
            track.validate("Player", spawn)
            track.values["Player"] = tuple(spawn)
        else:
            city["markers"]["Player"] = spawn
            track = None
        self.launch(key, track, city, self.journal)

    def launch(self, key, track, city, journal):
        path = self.maps[key]
        ensure_idle()
        script = MapFile(GAME/"debug.gm", key)
        with ExitStack() as cleanup:
            script.create()
            cleanup.callback(script.remove)
            if journal == self.start_journal:
                changed = install_city_start(track, journal)
            elif city is not None:
                install_city(path, city, journal)
                changed = True
            else:
                changed = bool(track.terrain or track.values != track.original)
                if changed:
                    activate(track, journal)
            if changed:
                journal_id = journal.stat()

                def undo():
                    check(journal.exists() and os.path.samestat(journal.stat(), journal_id),
                          "Recovery file changed. Check the installed track.")
                    restore([path], journal)

                cleanup.callback(undo)
            process = start_game(GAME, minimized=True)
            self.quick_pid = process.pid
            # Keep recovery alive even after the browser and idle HTTP server close.
            self.quick_thread = threading.Thread(target=self.finish_quick,
                                                 args=(process, cleanup.pop_all()), daemon=False)
            self.quick_thread.start()

    def finish_quick(self, process, cleanup):
        error = None
        try:
            code = process.wait()
            if code & 0xffffffff == 0xc0000005:
                # The user may close the dialog before the next status poll.
                if not self.quick_error:
                    error = "RC Cars exited with an access violation (0xC0000005)."
            elif code:
                error = f"RC Cars exited with code {code}."
        except Exception as exc:
            error = str(exc)
        with self.lock:
            # Status requests must not read the journal while it is being removed.
            try:
                cleanup.close()
            except Exception as exc:
                error = str(exc)
            self.quick_error = " ".join(filter(None, (self.quick_error, error))) or None
            self.quick_pid = None
            self.quick_thread = None

    def command(self, name, request):
        with self.lock:
            state = self.status()
            check(not state["watching"], "Wait for the current test to finish.")
            self.quick_error = None
            if name == "restore":
                check(state["active"] and state["active"] == request.get("active"),
                      "The active track changed. Refresh the editor.")
                if self.start_journal.exists():
                    restore(self.maps.values(), self.start_journal)
                restore(self.maps.values(), self.journal)
            else:
                key = request["key"]
                check(key in self.maps, "Unknown track")
                path = self.maps[key]
                if name == "start-installed":
                    self.watcher = None
                    self.start_installed_city(key, state, request)
                elif name in ("install-city", "quick-city"):
                    check(key == "Urban_2" and not state["active"], "Restore the active slot first.")
                    check(not (GAME/"debug.gm").exists(), "A debug.gm file already exists.")
                    check(isinstance(request.get("city"), dict), "Missing City scene.")
                    self.watcher = None
                    if name == "quick-city":
                        self.quick_test(key, request, request["city"])
                    else:
                        install_city(path, request["city"], self.journal)
                elif name == "apply":
                    track = Track(path, False)
                    track.load(request["project"])
                    activate(track, self.journal)
                elif name == "quick":
                    check(not state["active"], "Restore the active variant first.")
                    check(not (GAME/"debug.gm").exists(), "A debug.gm file already exists.")
                    self.watcher = None
                    self.quick_test(key, request)
                elif name == "watch":
                    ensure_idle()
                    check(state["active"] in (None, path.name), "Restore the other track first.")
                    check(not (GAME/"debug.gm").exists(), "A debug.gm file already exists.")
                    self.watcher = subprocess.Popen(
                        [sys.executable, "-m", "e2e", "--watch", "--track", key, "--timeout", "120"],
                        cwd=ROOT, creationflags=subprocess.CREATE_NO_WINDOW)
                    return self.status()
                else:
                    raise ValueError("Unknown command")
            self.watcher = None
            return self.status()


def server(initial=None, *, session=None):
    session = session or Session(catalog(), JOURNAL)
    maps = session.maps
    prefix = "/" + secrets.token_urlsafe(20) + "/"
    assets = {"": ROOT/"world.html", "world.js": ROOT/"world.js", "boot.js": ROOT/"boot.js",
              "surfaces.js":ROOT/"surfaces.js", "hierarchy.js":ROOT/"hierarchy.js",
              "city.js":ROOT/"city.js", "city-art.js":ROOT/"city-art.js",
              "vehicle.js":ROOT/"vehicle.js", "street-props.js":ROOT/"street-props.js",
              "city-drive.js":ROOT/"city-drive.js", "canal.js":ROOT/"canal.js",
              "fish-market.js":ROOT/"fish-market.js",
              "district.js":ROOT/"district.js",
              "city-land.js":ROOT/"city-land.js",
              "city-horizon.js":ROOT/"city-horizon.js",
              "view-batches.js":ROOT/"view-batches.js",
              "mesh-index.js":ROOT/"mesh-index.js", "people.js":ROOT/"people.js",
              "handles.js":ROOT/"handles.js", "spawn.js":ROOT/"spawn.js"}
    for lib in ("three.module.min.js","three.core.min.js"):
        assets[lib] = ROOT/"node_modules"/"three"/"build"/lib

    class Handler(BaseHTTPRequestHandler):
        def log_message(self,*args):
            pass

        def do_POST(self):
            if (self.headers.get("Host") != self.server.authority
                    or self.headers.get("Origin") != "http://" + self.server.authority
                    or self.headers.get("Content-Type") != "application/json"
                    or not self.path.startswith(prefix)):
                return self.send_error(403)
            self.connection.settimeout(15)
            try:
                size = int(self.headers.get("Content-Length", "0"))
                limit = 64 if self.path in (prefix+"install-city", prefix+"quick-city") else 16
                check(0 < size <= limit*1024*1024, "Invalid project size")
                request = json.loads(self.rfile.read(size))
                result = session.command(self.path[len(prefix):], request)
                self.respond(json.dumps(result).encode(), "application/json")
            except Exception as error:
                self.respond(json.dumps(dict(error=str(error))).encode(), "application/json", 400)

        def do_GET(self):
            if self.headers.get("Host")!=self.server.authority or not self.path.startswith(prefix):
                return self.send_error(404)
            self.server.last = time.monotonic()
            name = self.path[len(prefix):]
            if "--diagnose" in sys.argv and sys.stdout and len(name)<120:
                print(name,flush=True)
            mime = "application/json"
            try:
                if name in assets:
                    body = assets[name].read_bytes()
                    mime = "text/javascript" if name else "text/html"
                elif name=="catalog":
                    body=json.dumps(dict(maps=list(maps),initial=initial,materials=CITY_MATERIALS)).encode()
                elif name=="city-people":
                    mime="application/octet-stream"
                    body=people_buffer()
                elif name=="canal-materials":
                    mime="application/octet-stream"
                    body=canal_materials()
                elif name=="city-materials":
                    mime="application/octet-stream"
                    body=city_materials()
                elif name=="status":
                    with session.lock:
                        body=json.dumps(session.status()).encode()
                elif name.startswith("surfaces/") and name[9:] in maps:
                    data=maps[name[9:]].read_bytes()
                    if self.headers.get("If-Match") != digest(data):
                        return self.send_error(412)
                    mime="application/octet-stream"
                    body=surface_buffer(data)
                elif name in ("alive","ready","webgl-error","module-error","scene-error"):
                    body=b"{}"
                elif name.startswith("scene/") and name[6:] in maps:
                    path=maps[name[6:]]
                    track=Track(path,False)
                    data=path.read_bytes()
                    check(digest(data)==track.digest)
                    body=json.dumps(World(data).export(track),separators=(",",":"),allow_nan=False).encode()
                else:
                    return self.send_error(404)
            except Exception as exc:
                return self.send_error(500,str(exc))
            self.respond(body, mime)

        def respond(self, body, mime, status=200):
            self.send_response(status)
            self.send_header("Content-Type",mime if mime=="application/octet-stream" else mime+"; charset=utf-8")
            self.send_header("Content-Length",str(len(body)))
            self.send_header("Cache-Control","no-store")
            self.send_header("Referrer-Policy","no-referrer")
            self.send_header("Content-Security-Policy","default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'")
            self.end_headers()
            try:
                self.wfile.write(body)
            except ConnectionError:
                pass

    httpd=ThreadingHTTPServer(("127.0.0.1",0),Handler)
    httpd.authority="127.0.0.1:"+str(httpd.server_port)
    httpd.url="http://"+httpd.authority+prefix
    httpd.last=time.monotonic()
    return httpd


if __name__=="__main__":
    initial=json.loads(sys.stdin.buffer.readline()) if "--project" in sys.argv else None
    try:
        httpd = server(initial)
        if not (ROOT/"node_modules/three/build/three.module.min.js").is_file():
            raise RuntimeError("Three.js is missing. Run npm ci in the editor folder.")
    except (OSError, ValueError, RuntimeError) as error:
        from tkinter import messagebox
        messagebox.showerror("RC Cars Map Editor", str(error))
        raise SystemExit(1)
    with httpd:
        httpd.timeout=5
        open_editor(httpd.url)
        while time.monotonic()-httpd.last<600:
            httpd.handle_request()
