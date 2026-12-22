"""Exercise the local HTTP commands against a synthetic scene only."""
import json
from pathlib import Path
import tempfile
import threading
import unittest
from unittest.mock import patch
from urllib.request import Request, urlopen
from urllib.error import HTTPError

from rccars.circuits import JOURNAL, ROOT, Track
from rccars.server import Session, editor_command, server
from rccars.launch import exception_message
from .test_circuits import fixture


class BrowserTests(unittest.TestCase):
    def test_game_exception_status(self):
        message = exception_message(["Hardware exception", "Access violation", "0x00493280"])
        self.assertIn("0x00493280", message)
        self.assertIsNone(exception_message(["0x00493280"]))
        self.assertIsNone(exception_message(["Select a graphics driver"]))

    def test_crash_between_status_updates(self):
        from contextlib import ExitStack
        from unittest.mock import Mock
        with tempfile.TemporaryDirectory() as folder:
            for code in (-1073741819, 0xC0000005):
                session = Session({}, Path(folder)/"test.json")
                process = Mock()
                process.wait.return_value = code
                session.finish_quick(process, ExitStack())
                self.assertIn("access violation", session.status()["test"])

    def test_isolated_browser(self):
        with patch.dict("os.environ", {"LOCALAPPDATA": "Local Data"}):
            cmd = editor_command(Path("chrome.exe"), "http://localhost/editor")
        profile = Path("Local Data") / "RC Cars Map Editor" / "chrome-profile"
        self.assertIn(f"--user-data-dir={profile}", cmd)
        self.assertIn("--use-angle=d3d11", cmd)
        self.assertIn("--app=http://localhost/editor", cmd)


class EditorTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.path = Path(temp.name) / "beach_1.sb"
        self.path.write_bytes(fixture())
        self.session = Session({"Beach_1": self.path}, self.path.with_suffix(".json"))
        self.httpd = server(session=self.session)
        self.addCleanup(self.httpd.server_close)
        threading.Thread(target=self.httpd.serve_forever, daemon=True).start()
        self.addCleanup(self.httpd.shutdown)

    def post(self, name, origin=None, **data):
        headers = {"Content-Type": "application/json", "Origin": origin or "http://" + self.httpd.authority}
        body = json.dumps({"key": "Beach_1", **data}).encode()
        with urlopen(Request(self.httpd.url + name, body, headers), timeout=5) as response:
            return json.load(response)

    def test_project_paths_and_web_modules(self):
        project = Path(__file__).resolve().parents[1]
        self.assertEqual(ROOT, project)
        self.assertEqual(JOURNAL.parent, project)
        web = project / "web"
        with urlopen(self.httpd.url, timeout=5) as response:
            self.assertEqual(response.read(), (web / "world.html").read_bytes())
        for module in web.rglob("*.js"):
            route = module.relative_to(web).as_posix()
            with self.subTest(route=route), urlopen(self.httpd.url + route, timeout=5) as response:
                self.assertEqual(response.headers.get_content_type(), "text/javascript")
                self.assertEqual(response.read(), module.read_bytes())

    @patch("rccars.circuits.ensure_idle")
    @patch("rccars.city_export.ensure_idle")
    @patch("rccars.server.ensure_idle")
    @patch("rccars.server.start_game")
    def test_city_commands_use_only_urban_2(self, start, *_):
        from .test_city_export import fixture as slot, sample
        path = self.path.with_name("urban_2.sb")
        path.write_bytes(slot())
        self.session.maps["Urban_2"] = path
        data = dict(key="Urban_2", city=sample())
        with patch("rccars.server.GAME", path.parent):
            with self.assertRaises(HTTPError):
                self.post("install-city", city=sample())
            state = self.post("install-city", **data)
            self.assertEqual(state["city"], "City_2.sb")
            self.assertEqual(Track(path, False).route, data["city"]["route"])
            with self.assertRaises(HTTPError):
                self.post("quick-city", **data, spawn=[1,.5,-2,90])
            self.post("restore", active=path.name)
            self.assertEqual(path.read_bytes(), slot())
            start.assert_not_called()
            quit_game = threading.Event()
            start.return_value.wait.side_effect = lambda: 0 if quit_game.wait(10) else 1
            try:
                status = self.post("quick-city", **data, spawn=[1,.5,-2,90])
                worker = self.session.quick_thread
                self.assertTrue(status["quick"])
                self.assertEqual(Track(path, False).values["Player"], (1,.5,-2,90))
                self.assertEqual((path.parent/"debug.gm").read_bytes(), b"Map Urban_2\r\n")
                start.assert_called_once_with(path.parent, minimized=True)
            finally:
                quit_game.set()
            worker.join(3)
            self.assertFalse(self.session.journal.exists() or (path.parent/"debug.gm").exists())
            self.assertEqual(path.read_bytes(), slot())
            self.assertEqual(self.path.read_bytes(), fixture())

    @patch("rccars.circuits.ensure_idle")
    @patch("rccars.city_export.ensure_idle")
    @patch("rccars.server.ensure_idle")
    @patch("rccars.server.start_game")
    def test_start_line_preserves_installed_city(self, start, *_):
        from .test_city_export import fixture as slot, sample
        path = self.path.with_name("urban_2.sb")
        path.write_bytes(slot())
        self.session.maps["Urban_2"] = path
        data = dict(key="Urban_2", installed="City_2.sb")
        with patch("rccars.server.GAME", path.parent):
            self.post("install-city", key="Urban_2", city=sample())
            export = path.read_bytes()
            journal = self.session.journal.read_bytes()
            with self.assertRaises(HTTPError):
                self.post("start-installed", key="Urban_2", installed="City_1.sb")
            start.assert_not_called()
            quit_game = threading.Event()
            start.return_value.wait.side_effect = lambda: 0 if quit_game.wait(10) else 1
            try:
                status = self.post("start-installed", **data)
                worker = self.session.quick_thread
                self.assertTrue(status["quick"])
                car = Track(path, False).values["Player"]
                self.assertEqual((car[0], car[2], car[3]), (1, -3, 180))
                self.assertAlmostEqual(car[1], .48)
                self.assertTrue(self.session.start_journal.exists())
                self.assertEqual(self.session.journal.read_bytes(), journal)
                self.assertEqual((path.parent/"debug.gm").read_bytes(), b"Map Urban_2\r\n")
                start.assert_called_once_with(path.parent, minimized=True)
                with patch("rccars.server.game_exception", return_value="RC Cars reported an access violation at 0x00493280."):
                    self.assertIn("0x00493280", self.session.status()["test"])
            finally:
                quit_game.set()
            worker.join(3)
            self.assertIn("0x00493280", self.session.status()["test"])
            self.assertEqual(path.read_bytes(), export)
            self.assertFalse(self.session.start_journal.exists())
            start.side_effect = OSError("Launch failed")
            with self.assertRaises(HTTPError):
                self.post("start-installed", **data)
            self.assertEqual(path.read_bytes(), export)
            self.assertEqual(self.session.journal.read_bytes(), journal)
            self.assertFalse(self.session.start_journal.exists() or (path.parent/"debug.gm").exists())
            # Simulate closing Python before the temporary start was undone.
            from rccars.circuits import activate
            interrupted = Track(path, False)
            interrupted.values["Player"] = (1, .48, -3, 180)
            activate(interrupted, self.session.start_journal)
            self.assertNotEqual(path.read_bytes(), export)
            self.post("restore", active=path.name)
            self.assertEqual(path.read_bytes(), slot())

    @patch("rccars.circuits.ensure_idle")
    def test_project_and_restore(self, idle):
        obj = Track(self.path).project()
        obj["changes"]["Player"] = [2, 1, 3, 45]
        with self.assertRaises(HTTPError) as error:
            self.post("apply", origin="https://example.org", project=obj)
        self.assertEqual(error.exception.code, 403)
        self.assertEqual(self.path.read_bytes(), fixture())
        result = self.post("apply", project=obj)
        self.assertEqual(result["active"], self.path.name)
        self.assertEqual(Track(self.path).values["Player"], (2, 1, 3, 45))
        with self.assertRaises(HTTPError):
            self.post("restore", active="wrong.sb")
        self.assertIsNone(self.post("restore", active=self.path.name)["active"])
        self.assertEqual(self.path.read_bytes(), fixture())

    @patch("rccars.server.ensure_idle")
    @patch("rccars.server.subprocess.Popen")
    def test_passive_steam_watch(self, start, idle):
        with patch("rccars.server.GAME", self.path.parent):
            start.return_value.poll.return_value = None
            self.assertTrue(self.post("watch")["watching"])
            args = start.call_args.args[0]
            self.assertIn("--watch", args)
            self.assertNotIn("--launch", args)
            with self.assertRaises(HTTPError):
                self.post("watch")
            start.return_value.poll.return_value = 3
            self.assertIn("120 seconds", self.session.status()["test"])
            start.return_value.poll.return_value = 0
            self.assertEqual(self.session.status()["test"], "Race confirmed")

    @patch("rccars.circuits.ensure_idle")
    @patch("rccars.server.ensure_idle")
    @patch("rccars.launch.psutil.Popen")
    def test_quick_uses_temporary_start_and_restores_on_exit(self, start, idle, idle_install):
        project = Track(self.path).project()
        project["changes"]["Player"] = [5, 1, 0, 90]
        spawn = [2, 1, -3, -45]
        quit_game = threading.Event()
        start.return_value.wait.side_effect = lambda: 0 if quit_game.wait(10) else 1
        folder = self.path.parent
        script = folder / "debug.gm"
        with patch("rccars.server.GAME", folder):
            try:
                status = self.post("quick", project=project, spawn=spawn)
                self.assertTrue(status["quick"] and status["watching"])
                self.assertEqual(script.read_bytes(), b"Map Beach_1\r\n")
                self.assertEqual(Track(self.path).values["Player"], tuple(spawn))
                self.assertEqual(start.call_args.args[0], [str(folder/"RCCars.exe"), "-dev", "-debug=5"])
                self.assertEqual(start.call_args.kwargs["startupinfo"].wShowWindow, 7)
                worker = self.session.quick_thread
                self.assertFalse(worker.daemon)
                with self.assertRaises(HTTPError):
                    self.post("restore", active=self.path.name)
                with self.assertRaises(HTTPError):
                    self.post("quick", project=project, spawn=spawn)
                start.assert_called_once()
            finally:
                quit_game.set()
            worker.join(timeout=3)
            self.assertFalse(self.session.status()["watching"])
            self.assertIsNone(self.session.status()["test"])
            self.assertFalse(script.exists() or self.session.journal.exists())
            self.assertEqual(self.path.read_bytes(), fixture())

    @patch("rccars.circuits.ensure_idle")
    @patch("rccars.server.ensure_idle")
    @patch("rccars.server.start_game", side_effect=OSError("Launch failed"))
    def test_quick_rejects_conflicts_and_rolls_back_launch_failure(self, start, idle, idle_install):
        project = Track(self.path).project()
        spawn = [1, 2, 3, 45]
        script = self.path.parent / "debug.gm"
        with patch("rccars.server.GAME", self.path.parent):
            with self.assertRaises(HTTPError):
                self.post("quick", project=project, spawn=[1, 100, 3, 45])
            script.write_bytes(b"existing")
            with self.assertRaises(HTTPError):
                self.post("quick", project=project, spawn=spawn)
            self.assertEqual(script.read_bytes(), b"existing")
            script.unlink()
            project["changes"]["Player"] = [0, 0, 1, 0]
            self.post("apply", project=project)
            with self.assertRaises(HTTPError):
                self.post("quick", project=project, spawn=spawn)
            self.assertEqual(Track(self.path).values["Player"], (0, 0, 1, 0))
            self.post("restore", active=self.path.name)
            start.assert_not_called()
            with self.assertRaises(HTTPError):
                self.post("quick", project=project, spawn=spawn)
            start.assert_called_once()
            self.assertFalse(script.exists() or self.session.journal.exists())
            self.assertEqual(self.path.read_bytes(), fixture())
