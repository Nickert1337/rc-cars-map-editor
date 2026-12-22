"""Build a reversible City race in the user's Urban 2 slot.

Only the installed scene provides the slot header, game-specific records and
texture references. New meshes, collision masks and lighting are generated here.
"""
from collections import defaultdict
from contextlib import contextmanager
import json
import math
import os
import re
import struct

import numpy as np

from .circuits import HEADER, JOURNAL, catalog, check, chunks, ensure_idle, scene
from .surfaces import CANAL_MATERIALS, CITY_MATERIALS, PEDESTRIANS, canal_tiles
from .terrain import COLLISION_SHAPE, NO_COLLISION, Grid, Patch, World, commit, digest, reverse


# TRANSP255B meshes in the installed levels also store an opaque alpha
# multiplier in the most significant byte of each face's 0x3020 field.
TRANSPARENT = 0x1000


def u32(value):
    return struct.pack("<I", value)


def checked_array(raw, columns, limit, bound, integer=False):
    check(isinstance(raw, list) and 0 < len(raw) <= limit*columns and len(raw) % columns == 0,
          "Invalid City buffer length.")
    a = np.asarray(raw)
    check(a.ndim == 1 and a.dtype.kind in ("iu" if integer else "iuf") and
          np.isfinite(a).all() and a.min() >= (0 if integer else -bound) and a.max() <= bound,
          "Invalid City buffer data.")
    return a.astype("<i4" if integer else "<f4").reshape(-1, columns)


def validate_markers(payload):
    route, markers = payload["route"], payload["markers"]
    check(isinstance(route, list) and 3 <= len(route) <= 128 and isinstance(markers, dict),
          "Invalid City route.")
    groups = []
    for name in route:
        check(isinstance(name, str), "Invalid City marker.")
        if name == f"cp_{len(groups)+1}":
            groups.append([name])
        else:
            check(groups and name == f"cp_{len(groups)}_{len(groups[-1])}", "Invalid City waypoint order.")
            groups[-1].append(name)
    check(2 <= len(groups) <= 32, "Invalid City gate count.")
    objects = payload.get("objects", {})
    check(isinstance(objects, dict) and len(objects) <= 15, "Invalid City object list.")
    for name, kind in objects.items():
        check(kind in ("Cola", "Tonic", "Conus", "Ball_CB") and isinstance(name, str)
              and re.fullmatch(kind+r"[1-9][0-9]?", name), "Unknown movable object.")
    for name in ["Player", *route, *objects]:
        pos = markers.get(name)
        check(isinstance(pos, list) and len(pos) == 4 and
              all(type(v) in (float, int) and math.isfinite(v) and abs(v) <= limit
                  for v, limit in zip(pos, (256, 96, 256, 10000))), "Invalid City start or marker.")
    return groups


# Seven gates fit the native courses. Keep all route coordinates, including
# the first gate, by turning redundant gates into ordinary child waypoints.
NATIVE_GATES = 7
ICON_GROUP = "NOSHDW_LM0_NC_TRANSP255B_CPP"


def native_groups(groups):
    result = [list(group) for group in groups]
    while len(result) > NATIVE_GATES:
        # Merge the two shortest adjacent groups. Never merge across the start.
        i = min(range(1, len(result)), key=lambda j: len(result[j-1])+len(result[j]))
        result[i-1].extend(result.pop(i))
    return result


def geometry(payload):
    xyz = checked_array(payload["xyz"], 3, 350000, 256)
    uv = checked_array(payload["uv"], 2, len(xyz), 1000)
    colors = checked_array(payload["colors"], 3, len(xyz), 4) if "colors" in payload else np.ones_like(xyz)
    check(len(xyz) == len(uv) == len(colors), "City vertex buffers disagree.")
    tri = checked_array(payload["triangles"], 3, 250000, len(xyz)-1, True)
    stock = payload["stock"]
    check(isinstance(stock, list) and 1 <= len(stock) <= 512 and len(stock) == len(payload["palette"])
          and all(name in CITY_MATERIALS+CANAL_MATERIALS for name in stock), "Unknown City material.")
    materials = checked_array(payload["materials"], 1, len(tri), len(stock)-1, True).ravel()
    parts = payload["parts"]
    check(len(materials) == len(tri) and isinstance(parts, list) and 1 <= len(parts) <= 2048,
          "Invalid City parts or face materials.")
    vertex = face = 0
    for part in parts:
        check(isinstance(part, list) and len(part) >= 7, "Invalid City mesh descriptor.")
        name, first, count, solid, offset, length, shape = part[:7]
        check(isinstance(name, str) and all(type(n) is int for n in (first, count, offset, length)) and
              type(solid) is bool and type(shape) is bool and first == vertex and offset == face and
              count > 0 and length > 0 and first+count <= len(xyz) and offset+length <= len(tri),
              "Invalid City mesh range.")
        indices = tri[offset:offset+length]
        check(indices.min() >= first and indices.max() < first+count, "Triangle crosses a City mesh boundary.")
        vertex += count
        face += length
    check(vertex == len(xyz) and face == len(tri), "Incomplete City geometry.")
    return xyz, uv, colors, tri, materials


class Writer:
    """Every field, including nested face and material records, has an absolute end pointer."""
    def __init__(self, prefix):
        self.data = bytearray(prefix)

    def field(self, tag, raw):
        self.data.extend(HEADER.pack(tag, len(self.data)+6+len(raw)))
        self.data.extend(raw)

    @contextmanager
    def block(self, tag, prefix=b""):
        start = len(self.data)
        self.field(tag, prefix)
        yield
        struct.pack_into("<I", self.data, start+2, len(self.data))

    @contextmanager
    def node(self, kind, name, index=0, flags=0, style=0x4001, surface=0):
        with self.block(0x9200, kind.encode("ascii")[::-1]):
            if name:
                self.field(0x4003, name.encode("ascii")+b"\0")
            self.field(0x3408, struct.pack("<6I", 5, index, 0, style, flags, surface))
            yield

    def relocate(self, data, start, end):
        # The tail contains slot-specific actors, sounds, scripts and metadata.
        # Only these three containers occur in the records we carry forward.
        for tag, a, b in chunks(data, start, end):
            if tag in (0x9200, 0x604, 0xa05):
                off = a if tag == 0xa05 else a+4
                with self.block(tag, data[a:off]):
                    self.relocate(data, off, b)
            else:
                self.field(tag, data[a:b])

    def transform(self, pos, mode=3):
        x, y, z, angle = pos
        self.field(0x300a, u32(mode))
        self.field(0x540b, struct.pack("<I9f", 9, x, y, z, 1, 1, 1, 0, angle, 0))

    def width(self):
        with self.block(0x604, u32(1)):
            with self.block(0xa05):
                self.field(0x4806, b"width\0")
                self.field(0x4807, b"4\0")

    def checkpoints(self, groups, markers):
        with self.node("FOLD", "Checkpoints"):
            self.width()
            self.field(0x307b, b"0000")
            for i, (gate, *waypoints) in enumerate(groups, 1):
                with self.node("MARK", f"cp_{i}"):
                    self.width()
                    self.transform(markers[gate])
                    for j, point in enumerate(waypoints, 1):
                        with self.node("MARK", f"cp_{i}_{j}"):
                            self.width()
                            self.transform(markers[point])

    @contextmanager
    def mesh(self, name, index, low, high, flags, style=0x4001):
        with self.node("MESH", name, index, flags, style):
            self.transform((0, 0, 0, 0), mode=0)
            x, y, z = low
            a, b, c = high
            self.field(0x7414, struct.pack("<I6f", 2, *low, *high))
            self.field(0x8215, struct.pack("<10f", y, b, x, z, a, z, a, c, x, c))
            self.field(0x8216, struct.pack("<4f", np.linalg.norm(high-low)*.5, *((high+low)*.5)))
            yield
            self.field(0x7029, bytes(12))
            self.field(0x5438, struct.pack("<I9f", 9, 0, 0, 0, 0, 0, 0, 1, 1, 1))
            self.field(0x302e, u32(0))
            self.field(0x302f, u32(0))
            self.field(0x7030, bytes(12))
            self.field(0x3031, u32(0))

    @contextmanager
    def group(self, *args):
        # Child nodes follow all of their parent's mesh properties.
        start = len(self.data)
        with self.mesh(*args):
            pass
        yield
        struct.pack_into("<I", self.data, start+2, len(self.data))

    def faces(self, idx, normals, textures, light_id, lighting, flags):
        alpha = u32(0xff000000 if flags & TRANSPARENT else 0)
        with self.block(0x617, u32(len(idx))):
            for i, face in enumerate(idx):
                with self.block(0x8218, u32(3)):
                    self.field(0x3419, u32(3)+face.tobytes())
                    self.field(0x3020, alpha)
                    self.field(0x3025, u32(0))
                    self.field(0x7027, normals[i].tobytes())
                    self.field(0x3022, u32(0))
                    if textures is not None:
                        with self.block(0x63a, u32(1 if lighting is None else 2)):
                            self.channel(textures[i], b"1SAB", face)
                            if lighting is not None:
                                self.channel(light_id, b"1_ML", lighting[i])

    def channel(self, index, name, face):
        with self.block(0x23b):
            self.field(0x303c, u32(index))
            self.field(0x303d, name)
            self.field(0x303e, u32(0))
            self.field(0x343f, u32(3)+face.tobytes())


def texture_catalog(data):
    """Only reuse texture names and properties from the game's installed material tables."""
    catalog_by_name = {}
    for _, kind, name, fields in scene(data):
        if kind != "GLTX" or 0x8232 in fields:
            continue
        _, idx, _, _, flags, surface = struct.unpack_from("<6I", data, fields[0x3408][0])
        catalog_by_name[name] = idx, flags, surface, fields.get(0x604)
    return catalog_by_name


def add_textures(writer, template, requested):
    existing = texture_catalog(template)
    ids = {name: record[0] for name, record in existing.items()}
    check(sorted(ids.values()) == list(range(len(ids))), "Unexpected Urban 2 texture layout.")
    remaining = set(requested)-set(ids)-set(CANAL_MATERIALS)
    if remaining:
        for path in catalog().values():
            if not remaining:
                break
            data = path.read_bytes()
            for name, (_, flags, surface, properties) in texture_catalog(data).items():
                if name not in remaining:
                    continue
                ids[name] = len(ids)
                with writer.node("GLTX", name, ids[name], flags, 0x20004001, surface):
                    if properties:
                        # Keep the native road-noise settings, excluding authoring paths.
                        a, b = properties
                        writer.relocate(data, a-HEADER.size, b)
                    writer.field(0x2431, struct.pack("<3I", 2, 0, 0))
                    writer.field(0x4034, name.encode("ascii")+b".bmp\0")
                remaining.remove(name)
    check(not remaining, "Some City materials are unavailable in this installation.")
    for name in CANAL_MATERIALS:
        if name in requested:
            ids[name] = len(ids)
            write_atlas(writer, ids[name], canal_tiles()[name].tobytes("raw", "BGR"), name)
    return ids


def make_atlas(colors, triangles, normals, night):
    """Bake the mean face tint into 16-pixel swatches of a new 512-square RGB lightmap."""
    tint = colors[triangles].mean(axis=1)
    shade = .72 + .28*np.maximum(0, normals @ np.array([-.31, .82, .48]))
    if night:
        shade = shade[:, None]*[.65, .71, .86]
    else:
        shade = shade[:, None]
    rgb = np.clip(np.sqrt(np.clip(tint, 0, 1.8))*shade, 0, 1)
    # Ten levels per channel fit within 32 by 32 isolated swatches.
    quant = np.rint(rgb*9).astype(np.int32)
    cells = quant @ np.array([100, 10, 1])
    swatches = np.arange(1024)
    ramp = ((swatches[:, None] // [1, 10, 100]) % 10)*255//9
    pixels = ramp.reshape(32, 32, 3).astype('u1').repeat(16, 0).repeat(16, 1)
    return pixels, cells


# Embedded images still need the same contact types as stock stone and wood.
CANAL_SURFACES = {"canal_setts": 2048, "canal_brick": 2048, "canal_stone": 2048, "canal_oak": 128}


def write_atlas(writer, index, pixels, name="lightmap___rds_00"):
    with writer.node("GLTX", name, index, 0x1000, 0x20004001, CANAL_SURFACES.get(name, 0)):
        writer.field(0x2431, struct.pack("<3I", 2, 0, 0))
        header = bytearray(160)
        struct.pack_into("<4s8I", header, 0, b"MISC", 0, 160, 0, 512, 512, 3, 1, 3)
        header[36:39] = b"RGB"
        header[44:50] = bytes([16, 23, 8, 15, 0, 7])
        struct.pack_into("<2I2d", header, 64, 639, 639, 1., 1.)
        struct.pack_into("<d", header, 96, 1.)
        struct.pack_into("<3f", header, 116, 1., 1., 1.)
        struct.pack_into("<f3I2f", header, 136, 1., 512, 512, 0, 1., 1.)
        writer.field(0x8232, header+pixels)


class CellTable:
    """Conservative grid of triangle masks for the new mesh list in X, Y, Z order."""
    def __init__(self, lo, hi):
        self.lo, self.hi = lo, hi
        self.dims = np.minimum(np.ceil(hi-lo), (144, 40, 144)).astype(int)
        self.scale = self.dims/(hi-lo)
        self.cells = defaultdict(list)
        self.visits = 0

    def add(self, mid, triangles):
        low = np.maximum(0, np.floor((triangles.min(axis=1)-self.lo)*self.scale-.002).astype(int))
        high = np.minimum(self.dims-1, np.floor((triangles.max(axis=1)-self.lo)*self.scale+.002).astype(int))
        size = len(triangles)
        self.visits += int(np.maximum(0, high-low+1).prod(axis=1).sum())
        check(self.visits <= 3000000, "City collision grid exceeds the export limit.")
        masks = defaultdict(lambda: bytearray((size+7)//8))
        _, ny, nz = map(int, self.dims)
        for i, ((x0, y0, z0), (x1, y1, z1)) in enumerate(zip(low.tolist(), high.tolist())):
            byte, bit = divmod(i, 8)
            for x in range(x0, x1+1):
                for y in range(y0, y1+1):
                    base = (x*ny+y)*nz
                    for cell in range(base+z0, base+z1+1):
                        masks[cell][byte] |= 1 << bit
        for cell, mask in masks.items():
            self.cells[cell].append((mid, size, mask))

    def write(self, writer):
        counts = np.zeros(self.dims.prod(), dtype="<u2")
        ids, sizes, masks = bytearray(), bytearray(), bytearray()
        for cell, rows in sorted(self.cells.items()):
            counts[cell] = len(rows)
            for mid, size, mask in rows:
                ids.extend(struct.pack("<H", mid))
                sizes.extend(u32(size))
                masks.extend(mask)
        with writer.node("COLL", "", flags=2, style=0x4009):
            writer.field(0x3498, struct.pack("<4I", 3, *self.dims))
            writer.field(0x7099, self.lo.tobytes())
            writer.field(0x709a, self.hi.tobytes())
            writer.field(0x309e, u32(len(ids)//2))
            writer.field(0x809d, counts.tobytes())
            writer.field(0x809c, ids)
            writer.field(0x349f, u32(len(ids)//2)+sizes)
            writer.field(0x1500, u32(len(masks))+masks)

    def visibility(self, writer, count):
        # Original HHID rows have 3 unsigned shorts plus floor(meshCount/8)+1 bytes.
        # All new objects are potentially visible. Never reuse visibility from the base map.
        bits = ((1 << count)-1).to_bytes(count//8+1, "little")
        with writer.node("HHID", "", flags=1, style=0x4009):
            writer.field(0x3490, struct.pack("<4I", 3, 8, 4, 8))
            writer.field(0x7091, self.lo.tobytes())
            writer.field(0x7092, self.hi.tobytes())
            writer.field(0x3093, u32(count))
            for x, y, z in np.ndindex(8, 4, 8):
                writer.field(0x8094, struct.pack("<3H", x, y, z)+bits)
            writer.field(0x8495, u32(0))


def face_normals(triangles):
    a, b, c = triangles.astype(float).transpose(1, 0, 2)
    normals = np.cross(b-a, c-a)
    lengths = np.linalg.norm(normals, axis=1)
    check(lengths.min() > 1e-10, "A City triangle has collapsed. Undo the last mesh edit.")
    return (normals/lengths[:, None]).astype("<f4")


def surface(writer, grid, index, name, xyz, uv, tri, normals, textures, flags, light_id=0, cells=None):
    points = xyz[tri]
    low = xyz.min(axis=0)-.001
    high = xyz.max(axis=0)+.001
    grid.add(index, points)
    with writer.mesh(name, index, low, high, flags):
        writer.field(0x7411, u32(len(xyz))+xyz.tobytes())
        lighting = None
        if textures is not None:
            if cells is not None:
                # A tiny UV triangle avoids a singular lightmap transform.
                atlas = (np.column_stack((cells % 32, cells // 32))+.5)/32
                coords = atlas[:, None, :] + np.array([[0, 0], [.002, 0], [0, .002]])
                lighting = np.arange(len(uv), len(uv)+len(tri)*3, dtype="<u4").reshape(-1, 3)
                uv = np.vstack([uv, coords.reshape(-1, 2)])
            writer.field(0x7413, u32(len(uv))+uv.astype("<f4").tobytes())
        writer.faces(tri, normals, textures, light_id, lighting, flags)


def city_objects(writer, grid, payload, buffers, ids, normals, cells):
    xyz, uv, _, tri, materials = buffers
    textures = np.array([ids[k] for k in payload["stock"]])[materials]
    index = 1
    for part in payload["parts"]:
        name, _, _, solid, offset, count, shape = part[:7]
        label = re.sub(r"[^a-zA-Z0-9_]", "_", name)[:24]
        flags = 0x100060
        if shape:
            flags |= COLLISION_SHAPE
        elif not solid:
            flags |= NO_COLLISION
        # The installed tracks use small per-mesh face masks. Bound the mask
        # overhead even for a single densely tessellated road or terrace.
        rows = np.arange(offset, offset+count)
        leaves = textures[rows] == ids.get("flora_7", -1)
        for selected, extra in ((rows[~leaves], 0), (rows[leaves], TRANSPARENT)):
            for start in range(0, len(selected), 384):
                batch = selected[start:start+384]
                vertices, inverse = np.unique(tri[batch], return_inverse=True)
                indices = inverse.reshape(-1, 3).astype("<u4")
                surface(writer, grid, index, f"City_{index}_{label}", xyz[vertices], uv[vertices],
                        indices, normals[batch], None if shape else textures[batch],
                        flags | extra, len(ids), cells[batch])
                index += 1
    return index


def icons(writer, grid, index, groups, markers, ids):
    uv = np.array([[0, 0], [1, 0], [1, 1], [0, 1]])
    tri = np.array([[3, 0, 1], [1, 2, 3]], dtype="<u4")
    for number, (gate, *_) in enumerate(groups, 1):
        x, y, z, angle = markers[gate]
        a = math.radians(angle)
        direction = np.array([math.sin(a), 0, math.cos(a)])
        across = np.array([math.cos(a), 0, -math.sin(a)])
        origin = np.array([x, y+.005, z])
        points = np.array([origin+(u-.5)*2*across+(.5-v)*2*direction for u, v in uv], dtype="<f4")
        tex = ids["icon_start" if number == 1 else "icon_chp_1" if number%2 == 0 else "icon_chp_3"]
        surface(writer, grid, index, f"ACP{number}", points, uv, tri,
                face_normals(points[tri]), [tex, tex], 0x2921060)
        index += 1
    return index


def sky(writer, grid, index, ids):
    # A new inward-facing octagonal sky ring using only the slot's sky reference.
    points, uv, faces = [], [], []
    for i in range(17):
        angle = i*math.tau/16
        for y, v in ((-12, 1), (64, 0)):
            points.append([110*math.cos(angle), y, 110*math.sin(angle)])
            uv.append([i/4, v])
        k = i*2
        if i:
            faces.extend([[k-2, k, k-1], [k, k+1, k-1]])
    points, tri = np.array(points, dtype="<f4"), np.array(faces, dtype="<u4")
    surface(writer, grid, index, "NOSHDW_LM0_NC", points, np.asarray(uv), tri,
            face_normals(points[tri]), [ids["sky_up_u"]]*len(tri), 0x2920060)
    return index+1


def build_city(data, payload):
    """Build and re-read an in-memory Urban 2 scene. Never touch the installed slot."""
    check(isinstance(payload, dict) and payload.get("track") in ("City_1.sb", "City_2.sb", "City_3.sb"),
          "Expected a City example.")
    actors = payload.get("actors")
    if actors is not None:
        check(isinstance(actors, list) and len(actors) <= 16, "Invalid City pedestrian list.")
        for actor in actors:
            check(isinstance(actor, list) and len(actor) == 5 and actor[0] in PEDESTRIANS and
                  all(type(v) in (float, int) and -256 <= v <= 256 for v in actor[1:]),
                  "Invalid City pedestrian.")
    groups = native_groups(validate_markers(payload))
    buffers = geometry(payload)
    xyz, _, colors, tri, _ = buffers
    markers = payload["markers"]
    objects = payload.get("objects", {})
    normals = face_normals(xyz[tri])
    image, cells = make_atlas(colors, tri, normals, payload["track"] == "City_3.sb")
    # Keep the header, model and external GLTX records at their original offsets.
    desc, end = next((a, b) for tag, a, b in chunks(data, 0, len(data)) if tag == 0x9200)
    model, stop = next((a, b) for tag, a, b in chunks(data, desc+4, end) if tag == 0x9200)
    records = [(data[a:a+4][::-1], a, b) for tag, a, b in chunks(data, model+4, stop) if tag == 0x9200]
    start = next(a-6 for kind, a, b in records if kind == b"MESH")
    check(end == stop == len(data) and data[desc:desc+4] == b"CSED" and
          data[model:model+4] == b"LDOM" and data[model+10:model+18] == b"urban_2\0",
          "City export requires the original Urban 2 game slot.")
    writer = Writer(data[:start])
    ids = add_textures(writer, data, payload["stock"])
    check({"sky_up_u", "icon_start", "icon_chp_1", "icon_chp_3"}.issubset(ids))
    limits = np.concatenate((xyz, np.array([markers[n][:3] for n in ["Player", *payload["route"], *objects]])))
    low = np.minimum(np.floor(limits.min(0))-3, [-52, -7, -87]).astype("<f4")
    high = np.maximum(np.ceil(limits.max(0))+3, [90, 8, 50]).astype("<f4")
    grid = CellTable(low, high)
    root_low, root_high = np.minimum(low, [-111, -13, -111]), np.maximum(high, [111, 65, 111])
    with writer.group("urban_2", 0, root_low, root_high, 0x100060, 0x6001):
        index = city_objects(writer, grid, payload, buffers, ids, normals, cells)
        gates = np.array([markers[g[0]][:3] for g in groups])
        with writer.group(ICON_GROUP, index,
                          gates.min(axis=0)-2, gates.max(axis=0)+2, 0x2921060):
            index = icons(writer, grid, index+1, groups, markers, ids)
        count = sky(writer, grid, index, ids)
    grid.write(writer)
    write_atlas(writer, len(ids), image.tobytes())
    wrote_objects = False
    for kind, pos, end in records:
        if kind not in (b"INST", b"FOLD"):
            continue
        name = next(data[a:b-1] for t, a, b in chunks(data, pos+4, end) if t == 0x4003)
        if name == b"Player":
            with writer.node("INST", "Player"):
                writer.transform(markers["Player"])
                writer.field(0x4072, b"Car1\0")
                writer.field(0x4074, b"\0")
            if actors:
                for number, (kind, *position) in enumerate(actors, 1):
                    with writer.node("INST", f"{kind}{number}"):
                        writer.transform(position)
                        writer.field(0x4072, kind.encode("ascii")+b"\0")
                        writer.field(0x4074, b"\0")
        elif actors is not None and name in (b"Guard", b"RepairMan"):
            # Original Urban positions fall outside the custom walkable areas.
            continue
        elif name == b"Checkpoints":
            writer.checkpoints(groups, markers)
        elif name == b"stones":
            # Replace the stock placements, referencing the installed stone library.
            with writer.node("FOLD", "stones"):
                writer.field(0x307b, b"0000")
                for label, asset in objects.items():
                    with writer.node("INST", label):
                        writer.transform(markers[label])
                        writer.field(0x4072, asset.encode("ascii")+b"\0")
                        writer.field(0x4074, b"\0")
                wrote_objects = True
        else:
            writer.relocate(data, pos-6, end)
    check(not objects or wrote_objects, "Urban 2 has no dynamic object folder.")
    grid.visibility(writer, count)
    for start in (model, desc):
        struct.pack_into("<I", writer.data, start-4, len(writer.data))
    result = bytes(writer.data)
    test = World(result)
    Grid(test)
    check(len(test.parts) == count and len(test.materials) == len(ids)+1, "City scene verification failed.")
    return result


def install_city(path, payload, journal=JOURNAL):
    """Install exactly one generated slot with the standard reversible version 2 journal."""
    ensure_idle()
    check(path.name.lower() == "urban_2.sb", "City export requires Urban 2.")
    check(not journal.exists(), "Restore the active variant first.")
    data = path.read_bytes()
    result = build_city(data, payload)
    undo = [(0, len(result), data.hex())]
    commit_city(path, result, digest(data), undo, journal, city=payload["track"])


def patch_legacy_route(data, patch, groups, markers):
    """Renumber existing icons in place and rebuild just the checkpoint tail."""
    ids = {int(group[0].split("_")[1]): i for i, group in enumerate(groups, 1)}
    for parents, kind, name, fields in scene(data):
        if kind != "MESH" or parents[-1:] != (ICON_GROUP,) or not re.fullmatch(r"(ACP|RCE)[1-9][0-9]?", name):
            continue
        old = int(name[3:])
        # Keep the mesh IDs and offsets used by collision and visibility data.
        label = f"ACP{ids[old]}" if old in ids else f"RCE{old}"
        start, end = fields[0x4003]
        check(len(label) < end-start, "Invalid City icon name.")
        patch.set(start, label.encode("ascii").ljust(end-start, b"\0"))

    desc, end = next((a,b) for t,a,b in chunks(data, 0, len(data)) if t == 0x9200)
    model, stop = next((a,b) for t,a,b in chunks(data, desc+4, end) if t == 0x9200)
    check(end == stop == len(data), "Unexpected City scene layout.")
    for tag, a, b in chunks(data, model+4, stop):
        if tag != 0x9200 or data[a:a+4] != b"DLOF":
            continue
        if not any(t == 0x4003 and data[i:j] == b"Checkpoints\0" for t,i,j in chunks(data, a+4, b)):
            continue
        start = a-HEADER.size
        writer = Writer(data[:start])
        writer.checkpoints(groups, markers)
        writer.relocate(data, b, stop)
        for pos in (model, desc):
            patch.set(pos-4, u32(len(writer.data)))
        patch.ops.append((start, stop-start, writer.data[start:]))
        return
    raise ValueError("City checkpoint folder missing.")


def install_city_start(track, journal):
    """Temporarily prepare Player and legacy City icons in a verified export."""
    data = track.path.read_bytes()
    check(digest(data) == track.digest, "Installed City scene changed. Launch canceled.")
    patch = Patch(data)
    for offset, raw in track.offsets():
        patch.set(offset, raw)
    groups = []
    for name in track.route:
        if track.types[name] == "Gate":
            groups.append([])
        groups[-1].append(name)
    if len(groups) > NATIVE_GATES:
        patch_legacy_route(data, patch, native_groups(groups), track.values)
    if not patch.ops:
        return False
    result, undo = patch.build()
    check(reverse(result, undo) == data, "City start recovery check failed.")
    commit_city(track.path, result, track.digest, undo, journal)
    return True


def commit_city(path, result, before, undo, journal, **metadata):
    after = digest(result)
    ensure_idle()
    check(digest(path.read_bytes()) == before, "The scene changed during export.")
    file = journal.open("x", encoding="utf-8")
    try:
        with file:
            json.dump(dict(version=2, track=path.name, before=before, after=after,
                           undo=undo, **metadata), file)
            file.flush()
            os.fsync(file.fileno())
    except OSError:
        # The installed scene is still untouched. Never leave a partial journal.
        journal.unlink(missing_ok=True)
        raise
    commit(path, result, before)
    check(digest(path.read_bytes()) == after, "Verification failed. Use Restore original.")
