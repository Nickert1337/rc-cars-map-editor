import struct
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from rccars.circuits import Track, activate, catalog, restore


def fixture():
    # Minimal synthetic scene. End pointers are absolute file offsets.
    data = bytearray()

    def field(tag, raw):
        data.extend(struct.pack("<HI", tag, len(data)+6+len(raw)) + raw)

    def node(kind, name, items):
        start = len(data)
        field(0x9200, kind[::-1])
        field(0x4003, name + b"\0")
        for tag, raw in items:
            field(tag, raw)
        struct.pack_into("<I", data, start+2, len(data))

    field(0x3801, struct.pack("<I", 6))
    field(0x4802, b"CREAT Studio Scene Project 6.0\0")
    node(b"COLL", b"", [(0x7099,struct.pack("<3f",-20,-5,-20)), (0x709a,struct.pack("<3f",20,5,20))])
    node(b"INST", b"Player", [(0x540b,struct.pack("<I9f",9,0,0,0,1,1,1,0,0,0))])
    return bytes(data)


class Checks(unittest.TestCase):
    def test_installed_scenes_read_only(self):
        maps = catalog()
        self.assertEqual(len(maps),10)
        for name,path in maps.items():
            with self.subTest(name=name):
                track = Track(path)
                self.assertGreater(len(track.faces),30000)
                self.assertGreater(len(track.route),10)
                self.assertEqual(list(track.offsets()),[])
                project = track.project()
                project["changes"] = {"Player":[1,2,float("nan"),4]}
                with self.assertRaises(ValueError):
                    track.load(project)
                self.assertEqual(track.values,track.original)

    @patch("rccars.circuits.ensure_idle")
    def test_activation_on_synthetic_data(self, idle):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder)/"test.sb"
            journal = Path(folder)/"test.json"
            path.write_bytes(fixture())
            track = Track(path)
            track.values["Player"] = (2.5, 1, -3, 45)
            activate(track, journal)
            self.assertEqual(Track(path).values, track.values)
            with self.assertRaises(ValueError):
                activate(track, journal)
            changed = path.read_bytes()
            path.write_bytes(changed+b"other")
            with self.assertRaises(ValueError):
                restore([path], journal)
            self.assertTrue(journal.exists())
            path.write_bytes(changed)
            restore([path], journal)
            self.assertEqual(path.read_bytes(),fixture())
            self.assertFalse(journal.exists())

if __name__ == "__main__":
    unittest.main()
