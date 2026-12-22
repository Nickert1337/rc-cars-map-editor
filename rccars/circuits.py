"""Local RC Cars scene inspection and reversible coordinate edits."""
import hashlib
import json
import math
import os
from pathlib import Path
import struct
import subprocess

ROOT = Path(__file__).resolve().parents[1]
GAME = Path(os.environ.get("RCCARS_DIR", r"C:\Program Files (x86)\Steam\steamapps\common\RCCars")).resolve()
DB = GAME / "RCCarsDB"
# Keep older installations recoverable across upgrades.
JOURNAL = ROOT / "active-variant.json"
if (ROOT / "actieve-variant.json").exists():
    JOURNAL = ROOT / "actieve-variant.json"
HEADER = struct.Struct("<HI")
TRS = struct.Struct("<9f")


def check(ok, message="Unknown or damaged scene"):
    if not ok:
        raise ValueError(message)


def chunks(data, start, end):
    while start < end:
        check(start + 6 <= end)
        tag, stop = HEADER.unpack_from(data, start)
        check(start + 6 <= stop <= end)
        yield tag, start + 6, stop
        start = stop


def scene(data):
    check(data[16:46] == b"CREAT Studio Scene Project 6.0")

    def walk(start, end, parents):
        check(len(parents) < 80)
        for tag, pos, stop in chunks(data, start, end):
            if tag != 0x9200:
                continue
            kind = data[pos:pos+4][::-1].decode("ascii")
            fields = {t: (a, b) for t, a, b in chunks(data, pos+4, stop) if t != 0x9200}
            a, b = fields.get(0x4003, (0, 0))
            name = data[a:b].rstrip(b"\0").decode("latin1")
            yield parents, kind, name, fields
            yield from walk(pos+4, stop, parents + (name,))

    yield from walk(0, len(data), ())


def catalog():
    check((GAME/"RCCars.sb").is_file() and DB.is_dir(),
          "RC Cars was not found. Set RCCARS_DIR to the folder containing RCCars.exe.")
    data = (GAME / "RCCars.sb").read_bytes()
    result = {}
    for path, kind, name, fields in scene(data):
        if kind == "MODL" and path[-1:] == ("Scenes",):
            a, b = fields[0x4048]
            location = (GAME / data[a:b-1].decode("ascii")).resolve()
            check(location.parent == DB.resolve() and location.suffix == ".sb")
            result[name] = location
    check(result, "No tracks found")
    return result


def mesh(data, fields):
    if 0x7411 not in fields or 0x0617 not in fields:
        return
    a, b = fields[0x7411]
    points = list(struct.iter_unpack("<3f", data[a+4:b]))
    a, b = fields[0x0617]
    for kind, u, v in chunks(data, a+4, b):
        if kind != 0x8218 or u+26 > v:
            continue
        tag, end = HEADER.unpack_from(data, u+4)
        if tag == 0x3419 and end == u+26 and struct.unpack_from("<I", data, u+10)[0] == 3:
            ids = struct.unpack_from("<3I", data, u+14)
            check(max(ids) < len(points), "Invalid triangle")
            yield tuple(points[i] for i in ids)


class Track:
    def __init__(self, path, geometry=True):
        self.path = path
        data = path.read_bytes()
        self.digest = hashlib.sha256(data).hexdigest()
        self.original = {}
        self.offset = {}
        self.types = {}
        self.faces = []
        self.bounds = None
        for parents, kind, name, fields in scene(data):
            if kind == "COLL":
                self.bounds = [struct.unpack_from("<3f", data, fields[t][0]) for t in (0x7099, 0x709a)]
            if geometry and kind == "MESH":
                self.faces.extend(mesh(data, fields))
            if kind == "MARK" and "Checkpoints" in parents:
                category = "Gate" if parents[-1] == "Checkpoints" else "Waypoint"
            elif kind == "INST" and name == "Player":
                category = "Start"
            elif kind == "INST" and parents[-1].lower() == "stones":
                category = "Object"
            else:
                continue
            a, b = fields[0x540B]
            check(b-a == 40 and struct.unpack_from("<I", data, a)[0] == 9)
            if name in self.offset:
                check(category == "Object", "Duplicate name " + name)
                base, index = name, 2
                while name in self.offset:
                    name = f"{base} ({index})"
                    index += 1
            self.offset[name] = a+4
            values = TRS.unpack_from(data, a+4)
            self.original[name] = tuple(values[i] for i in (0, 1, 2, 7))
            self.types[name] = category
        check(self.bounds and "Player" in self.original)
        self.route = sorted((n for n in self.types if self.types[n] in ("Gate", "Waypoint")),
                            key=lambda n: tuple(int(x) for x in n.split("_")[1:]))
        self.values = self.original.copy()
        self.terrain = {}

    def validate(self, name, values):
        check(name in self.offset and len(values) == 4, "Unknown marker")
        check(all(type(x) in (float, int) and math.isfinite(x) and abs(x) < 10000 for x in values),
              "Enter valid numbers")
        for value, low, high, old in zip(values[:3], *self.bounds, self.original[name]):
            check(min(low, old) <= value <= max(high, old), "Marker lies outside the scene")

    def project(self):
        changes = {n: v for n, v in self.values.items() if v != self.original[n]}
        if self.terrain:
            return dict(version=2, track=self.path.name, source=self.digest, changes=changes, terrain=self.terrain)
        return dict(version=1, track=self.path.name, source=self.digest, changes=changes)

    def load(self, obj):
        check(obj["version"] in (1,2) and obj["track"] == self.path.name and obj["source"] == self.digest,
              "The source track has changed. Restore any active variant first.")
        values = self.original.copy()
        for name, pos in obj["changes"].items():
            self.validate(name, pos)
            values[name] = tuple(pos)
        terrain = obj.get("terrain", {})
        if terrain:
            from .terrain import World
            data = self.path.read_bytes()
            check(hashlib.sha256(data).hexdigest()==self.digest)
            world = World(data)
            edits = world.edits(terrain)
            if self.faces:
                updated = []
                from .terrain import faces
                for _,fields,start,pts in world.parts:
                    if len(pts):
                        for idx,_,_ in faces(data,fields):
                            updated.append(tuple(tuple(edits.get(start+i,pts[i])) for i in idx))
                self.faces = updated
        self.terrain = terrain
        self.values = values

    def offsets(self):
        for name, values in self.values.items():
            self.validate(name, values)
            for idx, old, new in zip((0, 1, 2, 7), self.original[name], values):
                if old != new:
                    yield self.offset[name] + idx*4, struct.pack("<f", new)


def ensure_idle():
    result = subprocess.run(["tasklist.exe", "/FI", "IMAGENAME eq RCCars.exe", "/NH"],
                            capture_output=True, check=True, creationflags=subprocess.CREATE_NO_WINDOW)
    check(b"rccars.exe" not in result.stdout.lower(), "Exit RC Cars using Quit first.")


def replace_values(path, changes, expected, target):
    with path.open("r+b") as handle:
        check(hashlib.sha256(handle.read()).hexdigest() == expected, "Source file changed")
        for offset, raw in changes:
            handle.seek(offset)
            handle.write(raw)
        handle.flush()
        os.fsync(handle.fileno())
        handle.seek(0)
        check(hashlib.sha256(handle.read()).hexdigest() == target, "Verification failed. Use Restore original.")


def activate(track, journal=JOURNAL):
    ensure_idle()
    check(not journal.exists(), "Restore the active variant first")
    if track.terrain:
        from .terrain import install
        return install(track,journal)
    changes = list(track.offsets())
    check(changes, "Move a marker or edit the terrain first")
    data = bytearray(track.path.read_bytes())
    check(hashlib.sha256(data).hexdigest() == track.digest, "The scene has changed")
    undo = {}
    for offset, raw in changes:
        undo[offset] = data[offset:offset+4].hex()
        data[offset:offset+4] = raw
    target = hashlib.sha256(data).hexdigest()
    with journal.open("x", encoding="utf-8") as file:
        json.dump(dict(track=track.path.name, before=track.digest, after=target, undo=undo), file)
        file.flush()
        os.fsync(file.fileno())
    replace_values(track.path, changes, track.digest, target)


def restore(paths, journal=JOURNAL):
    ensure_idle()
    obj = json.loads(journal.read_text(encoding="utf-8"))
    path = next(p for p in paths if p.name == obj["track"])
    if obj.get("version")==2:
        from .terrain import uninstall
        return uninstall(path,obj,journal)
    track = Track(path, geometry=False)
    valid = {off+i for off in track.offset.values() for i in (0, 4, 8, 28)}
    data = bytearray(path.read_bytes())
    changes = [(int(k), bytes.fromhex(v)) for k, v in obj["undo"].items()]
    for offset, raw in changes:
        check(offset in valid and len(raw) == 4)
        data[offset:offset+4] = raw
    check(hashlib.sha256(data).hexdigest() == obj["before"],
          "Scene changed externally. Restore canceled.")
    replace_values(path, changes, track.digest, obj["before"])
    journal.unlink()
