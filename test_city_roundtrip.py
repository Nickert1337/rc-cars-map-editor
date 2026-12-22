"""Exercise the City export buttons using a private copy of Urban 2."""
from pathlib import Path
import tempfile
import threading
import unittest
from unittest.mock import patch

import numpy as np
from playwright.sync_api import sync_playwright

from circuits import Track, catalog, scene
from fly import Session, server
from surfaces import CANAL_MATERIALS, canal_materials, rgba
from terrain import Grid, World, faces


class CityRoundTrip(unittest.TestCase):
    def assert_masks(self, data):
        world = World(data)
        grid = Grid(world)
        count = 0
        for mid, (name, fields, _, pts) in enumerate(world.parts):
            if name == "NOSHDW_LM0_NC" or 0x0617 not in fields:
                continue
            tri = [idx for idx, _, _ in faces(data, fields)]
            if not tri:
                continue
            centers = pts[np.asarray(tri)].mean(axis=1)
            cells = np.floor((centers-grid.lo)*grid.scale).astype(int)
            keys = np.ravel_multi_index(cells.T, grid.dims)*len(world.parts)+mid
            rows = np.searchsorted(grid.keys, keys)
            np.testing.assert_array_equal(grid.keys[rows], keys)
            byte, bit = np.divmod(np.arange(len(tri)), 8)
            mask = grid.mask[grid.starts[rows]+byte]
            self.assertTrue(((mask >> bit) & 1).all(), mid)
            count += len(tri)
        self.assertGreater(count, 10000)
        return count

    def test_examples(self):
        original = catalog()["Urban_2"].read_bytes()
        with tempfile.TemporaryDirectory() as folder, sync_playwright() as pw:
            path = Path(folder)/"urban_2.sb"
            path.write_bytes(original)
            session = Session({"Urban_2": path}, path.with_suffix(".json"))
            initial = dict(track="City_1.sb", source="City_1-layout-9", version=2)
            # Both HTTP commands target the private fixture, even during a live playtest.
            with (server(initial, session=session) as httpd, patch("fly.GAME", path.parent),
                  patch("city_export.ensure_idle"), patch("circuits.ensure_idle")):
                thread = threading.Thread(target=httpd.serve_forever, daemon=True)
                thread.start()
                try:
                    browser = pw.chromium.launch(headless=True, args=["--enable-gpu", "--enable-unsafe-swiftshader"])
                    page = browser.new_page()
                    page.set_default_timeout(60000)
                    page.route("**/*", lambda r: r.continue_() if r.request.method == "GET" or
                               r.request.url in (httpd.url+"install-city", httpd.url+"restore") else r.abort())
                    page.on("dialog", lambda d: d.accept())
                    page.goto(httpd.url)
                    for key in ("City_1", "City_2", "City_3"):
                        if key != "City_1":
                            page.select_option("#track", key)
                        page.wait_for_function("""key => document.querySelector('#track').value === key &&
                            document.querySelector('#textureStatus').textContent.includes('textures loaded')""", arg=key)
                        route = page.evaluate("""async key => {
                            const model = (await import('./city.js')).makeCity(key);
                            return model.route.map(n => model.markers[n]);
                        }""", key)
                        with page.expect_response("**/install-city") as result:
                            page.click("#installCity")
                        self.assertTrue(result.value.ok, result.value.status)
                        self.assertEqual(session.status()["city"], key+".sb")
                        track = Track(path, False)
                        self.assertLessEqual(sum(track.types[n] == "Gate" for n in track.route), 7)
                        np.testing.assert_allclose([track.values[n] for n in track.route], route, atol=1e-5)
                        data = path.read_bytes()
                        actors, materials = [], set()
                        preview = canal_materials() if key == "City_1" else b""
                        for _, kind, name, fields in scene(data):
                            if kind == "GLTX" and name in CANAL_MATERIALS:
                                a, b = fields[0x8232]
                                width, height, pixels = rgba(data[a:b])
                                self.assertEqual((width, height), (512, 512))
                                size = width * height * 4
                                start = CANAL_MATERIALS.index(name) * size
                                self.assertTrue(pixels == preview[start:start+size], name)
                                materials.add(name)
                            if kind == "INST" and 0x4072 in fields:
                                a, b = fields[0x4072]
                                if name != "Player":
                                    actors.append(data[a:b-1].decode("ascii"))
                        self.assertEqual(materials, set(CANAL_MATERIALS) if key == "City_1" else set())
                        self.assertEqual(actors, {"City_1": ["Woman", "Man"],
                                                  "City_2": ["Woman", "Man", "Woman"],
                                                  "City_3": ["Woman"]}[key])
                        count = self.assert_masks(data)
                        with page.expect_response("**/restore") as restored:
                            page.click("#cityRestore")
                        self.assertTrue(restored.value.ok, restored.value.status)
                        self.assertFalse(session.journal.exists())
                        self.assertTrue(path.read_bytes() == original)
                        print(key, count, "triangle masks checked, slot restored", flush=True)
                finally:
                    httpd.shutdown()
                    thread.join()
