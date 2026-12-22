"""City writer checks on synthetic geometry. No writes to the game installation."""
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import numpy as np

from rccars.circuits import Track, catalog, chunks, restore, scene
from rccars.city_export import TRANSPARENT, Writer, build_city, install_city, install_city_start, u32
from rccars.surfaces import layers, rgba
from rccars.terrain import Grid, NO_COLLISION, World, array, faces


def fixture():
    # A minimal, fully synthetic slot with one external road material.
    writer = Writer(b"")
    writer.field(0x3801, u32(6))
    writer.field(0x4802, b"CREAT Studio Scene Project 6.0\0")
    with writer.node("DESC", ""):
        with writer.node("MODL", "urban_2"):
            for i, name in enumerate(("sky_up_u", "icon_start", "icon_chp_1", "icon_chp_3", "beton", "flora_7")):
                with writer.node("GLTX", name, i):
                    writer.field(0x4034, b"test.bmp\0")
            for kind, name in (("MESH", "urban_2"), ("INST", "Player"), ("FOLD", "Checkpoints")):
                with writer.node(kind, name):
                    pass
    return bytes(writer.data)


def sample():
    return dict(track="City_2.sb", xyz=[-5,0,-5, 0,0,5, 5,0,-5,
                                        -2,0,0, 2,0,0, 2,3,0,
                                        1,5,3, 2,4,3, 3,5,3],
                triangles=[0,1,2, 3,4,5, 6,7,8], uv=[0,0, .5,1, 1,0]*3, colors=[1,.5,.5]*9,
                parts=[["Road",0,3,True,0,1,False],["Wall",3,3,True,1,1,False],
                       ["Flags",6,3,False,2,1,False]],
                palette=["pavers"], stock=["beton"], materials=[0,0,0],
                markers={"Player":[1,.5,-2,180],"cp_1":[1,.08,-3,180],
                         "cp_1_1":[-2,.08,-3,-90],"cp_2":[-1,.08,-1,90]},
                route=["cp_1","cp_1_1","cp_2"])


class CityTests(unittest.TestCase):
    @patch("rccars.city_export.ensure_idle")
    def test_journal_write_failure_preserves_original(self, idle):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder)/"urban_2.sb"
            journal = Path(folder)/"journal.json"
            path.write_bytes(fixture())
            with patch("rccars.city_export.os.fsync", side_effect=OSError("Disk full")):
                with self.assertRaises(OSError):
                    install_city(path, sample(), journal)
            self.assertEqual(path.read_bytes(), fixture())
            self.assertFalse(journal.exists())

    @patch("rccars.circuits.ensure_idle")
    @patch("rccars.city_export.ensure_idle")
    def test_synthetic_slot_install_and_recovery(self, idle, idle2):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder)/"urban_2.sb"
            journal = Path(folder)/"journal.json"
            path.write_bytes(fixture())
            payload = sample()
            install_city(path, payload, journal)
            self.assertEqual(json.loads(journal.read_text())["city"], "City_2.sb")
            with self.assertRaises(ValueError):
                install_city(path, payload, journal)
            track = Track(path, False)
            self.assertEqual(track.route, payload["route"])
            for name, pos in payload["markers"].items():
                np.testing.assert_allclose(track.values[name], pos)
            variant = path.read_bytes()
            path.write_bytes(variant+b"external")
            with self.assertRaises(ValueError):
                restore([path], journal)
            self.assertTrue(journal.exists())
            path.write_bytes(variant)
            restore([path], journal)
            self.assertEqual(path.read_bytes(), fixture())
            self.assertFalse(journal.exists())

    def test_exported_grid_normals_and_materials(self):
        data = build_city(fixture(), sample())
        world = World(data)
        grid = Grid(world)
        for mid, normal in [(1,[0,1,0]), (2,[0,0,1])]:
            _, fields, _, pts = world.parts[mid]
            self.assertFalse(array(data, fields, 0x3408, "<u4")[4] & NO_COLLISION)
            idx, u, v = next(faces(data, fields))
            normal_offset = next(a for t,a,b in chunks(data, u+4, v) if t == 0x7027)
            np.testing.assert_allclose(np.frombuffer(data, "<f4", 3, normal_offset), normal)
            ids, uv = layers(data, fields)
            self.assertEqual(world.materials[ids[0,0]], "beton")
            self.assertEqual(world.materials[ids[0,1]], "lightmap___rds_00")
            np.testing.assert_allclose(uv[0,0], [[0,0],[.5,1],[1,0]])
            centroid = pts[list(idx)].mean(axis=0)
            cell = np.floor((centroid-grid.lo)*grid.scale).astype(int)
            key = np.ravel_multi_index(tuple(cell), tuple(grid.dims))*len(world.parts)+mid
            row = int(np.searchsorted(grid.keys, key))
            self.assertEqual(grid.keys[row], key)
            self.assertEqual(grid.mask[grid.starts[row]] & 1, 1)
        self.assertTrue(array(data, world.parts[3][1], 0x3408, "<u4")[4] & NO_COLLISION)
        fields = next(f for _,k,n,f in scene(data) if k == "GLTX" and n.startswith("lightmap"))
        a, b = fields[0x8232]
        self.assertEqual(rgba(data[a:b])[:2], (512,512))
        hh = next(f for _,k,n,f in scene(data) if k == "HHID")
        self.assertEqual(array(data, hh, 0x3093, "<u4")[0], len(world.parts))
        mask = array(data, hh, 0x8094, "u1", skip=6)
        self.assertTrue(np.all(np.unpackbits(mask, bitorder="little")[:len(world.parts)]))

    def test_mixed_alpha_modes_and_checkpoint_icons(self):
        payload = sample()
        payload.update(stock=["beton","flora_7"], palette=["pavers","canopy"], materials=[0,1,1],
                       parts=[["Tree",0,9,True,0,3,False]])
        data = build_city(fixture(), payload)
        world = World(data)
        self.assertEqual(world.tree[4], ("ACP1", 3))
        for mid, count, alpha in [(1,1,False), (2,2,True), (4,2,True)]:
            fields = world.parts[mid][1]
            flags = array(data, fields, 0x3408, "<u4")[4]
            self.assertEqual(bool(flags & TRANSPARENT), alpha)
            entries = list(faces(data, fields))
            self.assertEqual(len(entries), count)
            for _,u,v in entries:
                opacity = next(data[b-1] for t,a,b in chunks(data, u+4, v) if t == 0x3020)
                self.assertEqual(opacity, 255 if alpha else 0)

    @patch("rccars.circuits.ensure_idle")
    @patch("rccars.city_export.ensure_idle")
    def test_two_digit_checkpoint_icons_and_legacy_start(self, *_):
        payload = sample()
        for number in range(3, 12):
            name = f"cp_{number}"
            payload["route"].append(name)
            payload["markers"][name] = [number/4, .08, 2, 0]
        data = build_city(fixture(), payload)
        nodes = list(scene(data))
        meshes = [name for _, kind, name, _ in nodes if kind == "MESH"]
        self.assertEqual([k for k in meshes if k.startswith("ACP")], [f"ACP{i}" for i in range(1,8)])
        self.assertEqual(len([k for _, k, _, _ in nodes if k == "MARK"]), len(payload["route"]))
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder)/"urban_2.sb"
            journal = Path(folder)/"race.start.json"
            path.write_bytes(data)
            expected = Track(path, False)
            self.assertEqual(sum(expected.types[k] == "Gate" for k in expected.route), 7)
            self.assertEqual(expected.values["cp_1"], (1, np.float32(.08), -3, 180))
            self.assertFalse(install_city_start(expected, journal))
            self.assertFalse(journal.exists())
            with patch("rccars.city_export.NATIVE_GATES", 11):
                original = build_city(fixture(), payload)
            for legacy in (original, original.replace(b"ACP10\0", b"RCE10\0").replace(b"ACP11\0", b"RCE11\0")):
                path.write_bytes(legacy)
                track = Track(path, False)
                self.assertTrue(install_city_start(track, journal))
                fixed = Track(path, False)
                self.assertEqual(fixed.values, expected.values)
                self.assertEqual([fixed.values[n] for n in fixed.route], [track.values[n] for n in track.route])
                Grid(World(path.read_bytes()))
                icons = [n for _, k, n, _ in scene(path.read_bytes()) if k == "MESH" and n.startswith("ACP")]
                self.assertEqual(icons, [f"ACP{i}" for i in range(1,8)])
                restore([path], journal)
                self.assertEqual(path.read_bytes(), legacy)

    def test_installed_template_read_only(self):
        path = catalog()["Urban_2"]
        data = path.read_bytes()
        payload = sample()
        payload["stock"] = ["wood_05"]
        result = build_city(data, payload)
        world = World(result)
        self.assertIn("wood_05", world.materials.values())
        self.assertEqual([n for _,k,n,_ in scene(result) if k == "MARK"], payload["route"])
        self.assertEqual(path.read_bytes(), data)

    def test_bad_geometry_or_marker_rejected(self):
        for key, value in (("stock", ["../test"]), ("route", ["cp_2","cp_1","cp_3"]),
                           ("materials", [7,0,0]), ("triangles", [0,1,3,3,4,5,6,7,8]),
                           ("actors", [["Unknown",0,0,0,0]]), ("actors", [["Man",1,2,3,float("nan")]]),
                           ("xyz", [float("nan")]*27), ("xyz", [0]*27)):
            with self.subTest(key=key):
                payload = sample()
                payload[key] = value
                with self.assertRaises(ValueError):
                    build_city(fixture(), payload)
