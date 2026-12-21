"""Exercise the local HTTP commands against a synthetic scene only."""
import json
from pathlib import Path
import tempfile
import threading
import unittest
from unittest.mock import patch
from urllib.request import Request, urlopen
from urllib.error import HTTPError

from circuits import Track
from fly import Session, server
from test_circuits import fixture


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
        body = json.dumps(dict(key="Beach_1", **data)).encode()
        with urlopen(Request(self.httpd.url + name, body, headers), timeout=5) as response:
            return json.load(response)

    @patch("circuits.ensure_idle")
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

    @patch("fly.ensure_idle")
    @patch("fly.subprocess.Popen")
    def test_passive_steam_watch(self, start, idle):
        with patch("fly.GAME", self.path.parent):
            start.return_value.poll.return_value = None
            self.assertTrue(self.post("watch")["watching"])
            args = start.call_args.args[0]
            self.assertIn("--watch", args)
            self.assertNotIn("--launch", args)
            with self.assertRaises(HTTPError):
                self.post("watch")
            start.return_value.poll.return_value = 0
            self.assertEqual(self.session.status()["test"], "Race confirmed")
