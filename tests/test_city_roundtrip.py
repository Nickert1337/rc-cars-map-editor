"""Exercise the City export buttons using a private copy of Urban 2."""
from pathlib import Path
import tempfile
import threading
import unittest
from unittest.mock import patch

import numpy as np
from playwright.sync_api import sync_playwright

from rccars.circuits import Track, catalog, scene
from rccars.server import Session, server
from rccars.surfaces import CANAL_MATERIALS, canal_materials, rgba
from rccars.terrain import NO_COLLISION, Grid, World, array, faces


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

    def test_canal_loop(self):
        original = catalog()["Urban_2"].read_bytes()
        with tempfile.TemporaryDirectory() as folder, sync_playwright() as pw:
            path = Path(folder)/"urban_2.sb"
            path.write_bytes(original)
            session = Session({"Urban_2": path}, path.with_suffix(".json"))
            initial = dict(track="City_1.sb", source="City_1-layout-15", version=2)
            stopped = threading.Event()
            # Exercise the entire temporary export with a simulated game process.
            with (server(initial, session=session) as httpd, patch("rccars.server.GAME", path.parent),
                  patch("rccars.city_export.ensure_idle"), patch("rccars.circuits.ensure_idle"), patch("rccars.server.ensure_idle"),
                  patch("rccars.server.start_game") as launch):
                launch.return_value.pid = None
                launch.return_value.wait.side_effect = lambda: 0 if stopped.wait(45) else 1
                thread = threading.Thread(target=httpd.serve_forever, daemon=True)
                thread.start()
                try:
                    browser = pw.chromium.launch(headless=True, args=["--enable-gpu", "--enable-unsafe-swiftshader"])
                    page = browser.new_page()
                    page.set_default_timeout(60000)
                    page.route("**/*", lambda r: r.continue_() if r.request.method == "GET" or
                               r.request.url == httpd.url+"quick-city" else r.abort())
                    page.on("dialog", lambda d: d.accept())
                    page.goto(httpd.url)
                    key = "City_1"
                    page.wait_for_function("""key => document.querySelector('#track').value === key &&
                        document.querySelector('#textureStatus').textContent.includes('textures loaded')""", arg=key)
                    route = page.evaluate("""async key => {
                        const model = (await import('./city/city.js')).makeCity(key);
                        const {driver} = await import('./drive/city-drive.js');
                        const [x,y,z,heading] = model.markers.cp_1;
                        const car = driver(model,model.xyz,[x,y+.4,z,heading]);
                        for (let frame=0; frame<120; frame++) {
                            const hit = car.advance(1/120,1,0);
                            if (hit || car.airborne || Math.abs(car.pitch) > Math.PI/60)
                                throw Error(key+' has an obstructed or uneven start at frame '+frame);
                        }
                        if (Math.hypot(car.position.x-x,car.position.z-z) < 2)
                            throw Error(key+' failed to accelerate from the start line');
                        return model.route.map(n => model.markers[n]);
                    }""", key)
                    page.click("#objectMode")
                    page.select_option("#category", "Object")
                    page.select_option("#selection", "Cola1")
                    page.fill("#posX", "14.25")
                    page.fill("#yaw", "45")
                    page.click("#transform button[type=submit]")
                    with page.expect_response("**/quick-city") as result:
                        page.click("#startLine")
                    self.assertTrue(result.value.ok, result.value.status)
                    self.assertEqual(session.status()["city"], key+".sb")
                    launch.assert_called_once_with(path.parent, minimized=True)
                    track = Track(path, False)
                    x, y, z, yaw = track.values["cp_1"]
                    np.testing.assert_allclose(track.values["Player"], (x, y+.4, z, yaw), atol=1e-5)
                    self.assertLessEqual(sum(track.types[n] == "Gate" for n in track.route), 7)
                    np.testing.assert_allclose([track.values[n] for n in track.route], route, atol=1e-5)
                    data = path.read_bytes()
                    actors, materials = [], set()
                    start_faces = {"paint": 0, "structure": 0}
                    district_meshes = {"Fish_delivery_van", "Herring_counter", "Crushed_ice_and_herring",
                                       "Kitchen_serving_hatch", "Serving_board_launch", "Fallen_delivery_bike",
                                       "Escalator_balustrades", "Inspection_pit", "Tram_over_inspection_pit",
                                       "Hinged_loading_ramp", "Freight_barge_1", "Freight_barge_2",
                                       "Station_lawns", "Mill_lawns", "Quay_walls", "Canal_water",
                                       "Park_bandstand", "Garden_promenade",
                                       "North_terrace_1", "East_terrace_1", "West_terrace_1", "South_terrace_1"}
                    exported_meshes = set()
                    clutter = {}
                    preview = canal_materials()
                    for parents, kind, name, fields in scene(data):
                        if kind == "MESH":
                            self.assertNotIn("_Soda_can_", name)
                            for label in district_meshes:
                                if name.endswith("_" + label):
                                    flags = array(data, fields, 0x3408, "<u4")[4]
                                    self.assertEqual(bool(flags & NO_COLLISION),
                                                     label in {"Crushed_ice_and_herring", "Canal_water"}, name)
                                    exported_meshes.add(label)
                        if kind == "MESH" and name.endswith(("_Start_arch", "_Start_line", "_Start_paint")):
                            paint = name.endswith("_Start_paint")
                            flags = array(data, fields, 0x3408, "<u4")[4]
                            self.assertEqual(bool(flags & NO_COLLISION), paint, name)
                            start_faces["paint" if paint else "structure"] += sum(1 for _ in faces(data, fields))
                        if kind == "GLTX" and name in CANAL_MATERIALS:
                            surface = array(data, fields, 0x3408, "<u4")[5]
                            self.assertEqual(surface, 128 if name == "canal_oak" else 2048, name)
                            a, b = fields[0x8232]
                            width, height, pixels = rgba(data[a:b])
                            self.assertEqual((width, height), (512, 512))
                            size = width * height * 4
                            start = CANAL_MATERIALS.index(name) * size
                            self.assertTrue(pixels == preview[start:start+size], name)
                            materials.add(name)
                        if kind == "INST" and 0x4072 in fields:
                            a, b = fields[0x4072]
                            if parents[-1] == "stones":
                                clutter[name] = data[a:b-1].decode("ascii")
                                self.assertEqual(track.types[name], "Object")
                            elif name != "Player":
                                actors.append(data[a:b-1].decode("ascii"))
                    self.assertEqual(start_faces["paint"], 64 * 12)
                    self.assertEqual(exported_meshes, district_meshes)
                    self.assertEqual(len(clutter), 15)
                    self.assertEqual(set(clutter.values()), {"Cola", "Tonic", "Ball_CB", "Conus"})
                    self.assertEqual(clutter["Cola1"], "Cola")
                    self.assertEqual(track.values["Cola1"][::3], (14.25, 45))
                    self.assertGreater(start_faces["structure"], 0)
                    self.assertEqual(materials, set(CANAL_MATERIALS))
                    self.assertEqual(actors, ["Woman", "Man", "Woman", "Man"])
                    count = self.assert_masks(data)
                    worker = session.quick_thread
                    stopped.set()
                    worker.join(timeout=10)
                    self.assertFalse(worker.is_alive())
                    self.assertFalse((path.parent/"debug.gm").exists())
                    self.assertIsNone(session.quick_error)
                    self.assertFalse(session.journal.exists())
                    self.assertTrue(path.read_bytes() == original)
                    print(key, count, "triangle masks checked, slot restored", flush=True)
                finally:
                    stopped.set()
                    worker = session.quick_thread
                    if worker:
                        worker.join(timeout=10)
                    httpd.shutdown()
                    thread.join()
