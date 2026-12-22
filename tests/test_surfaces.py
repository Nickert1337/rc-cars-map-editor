import struct
import unittest

import numpy as np

from rccars.circuits import catalog, Track
from rccars.surfaces import rgba, surface_buffer
from rccars.terrain import World


class SurfaceTests(unittest.TestCase):
    def test_pixel_formats(self):
        for fmt, pixel, bits, expected in [
            (b"RGB", [0, 248], [11, 15, 5, 10, 0, 4], [255, 0, 0, 255]),
            (b"ARGB", [0x12, 0xf3], [12, 15, 8, 11, 4, 7, 0, 3], [51, 17, 34, 255]),
            (b"AI", [33, 99], [], [33, 33, 33, 99]),
            (b"RGB", [1, 2, 3], [], [3, 2, 1, 255]),
            (b"ARGB", [1, 2, 3, 4], [], [3, 2, 1, 4]),
        ]:
            with self.subTest(pixel=pixel):
                data = bytearray(160)
                data[:4] = b"MISC"
                struct.pack_into("<3I", data, 16, 1, 1, len(pixel))
                data[36:36+len(fmt)] = fmt
                data[44:44+len(bits)] = bytes(bits)
                self.assertEqual(rgba(data + bytes(pixel)), (1, 1, bytes(expected)))
                with self.assertRaises(ValueError):
                    rgba(data)

    def test_all_installed_surfaces(self):
        for name, path in catalog().items():
            with self.subTest(track=name):
                data = path.read_bytes()
                model = World(data).export(Track(path, False))
                buffer = surface_buffer(data)
                count, total, expected = struct.unpack_from("<III", buffer)
                self.assertEqual(count * 3, len(model["triangles"]))
                self.assertEqual(total, expected)
                ids = np.frombuffer(buffer, "<i2", count * 4, 12).reshape(count, 4)
                self.assertTrue(np.any(ids[:, 1] >= 0))
                shapes = [part for part in model["parts"] if part[6]]
                self.assertTrue(shapes)
                for mesh, _, _, solid, start, size, _, _, mid in shapes:
                    self.assertTrue(solid, mesh)
                    self.assertTrue((ids[start:start+size, 0] == -1).all(), (mid, mesh))
                if name == "Country_1":
                    self.assertEqual(len(shapes), 121)
                    self.assertEqual(sum(part[5] for part in shapes), 4291)
                    self.assertEqual([(p[0], p[3], p[5], p[6]) for p in model["parts"] if p[7] == "group107"],
                                     [("CONSTR_telaga", True, 232, True), ("NC_telega", False, 888, False)])
                if name == "Beach_1":
                    # Missing textures alone must never reclassify a mesh.
                    self.assertTrue(any(not p[6] and (ids[p[4]:p[4]+p[5], 0] == -1).all()
                                        for p in model["parts"]))
                coords = np.frombuffer(buffer, "<f4", count * 24, 12 + ids.nbytes)
                self.assertTrue(np.isfinite(coords).all())
                offset = 12 + ids.nbytes + coords.nbytes
                seen = set()
                for _ in range(total):
                    index, width, height = struct.unpack_from("<III", buffer, offset)
                    self.assertIn(index, model["palette"])
                    self.assertGreater(width * height, 0)
                    seen.add(index)
                    offset += 12 + width * height * 4
                self.assertEqual(seen, set(np.unique(ids)) - {-1})
                self.assertEqual(offset, len(buffer))
