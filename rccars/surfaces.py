"""Prepare in-memory render buffers from one installed circuit."""
from functools import lru_cache
from pathlib import Path
import shutil
import struct
import subprocess

import numpy as np
from PIL import Image

from .circuits import DB, GAME, ROOT, check, chunks, scene
from .terrain import array, faces


CITY_MATERIALS = ("floor_2", "beton", "beton_2", "beton_3", "wall_t2", "wall_3",
                  "asphalt", "Sand_gravel_01", "wood_05", "wood_06", "wood_board",
                  "wood_red", "wood_blue", "wood_wight", "tile", "metall", "rust_05",
                  "sea", "flora_7", "grass", "window", "border")


CANAL_MATERIALS = ("canal_setts", "canal_brick", "canal_oak", "canal_stone")


@lru_cache(maxsize=1)
def canal_tiles():
    """Decode the bundled original material atlas into the engine's 512-square slots."""
    with Image.open(ROOT / "art" / "canal.png") as atlas:
        check(atlas.size == (1254, 1254), "Unexpected Canal material atlas.")
        tiles = {}
        for i, name in enumerate(CANAL_MATERIALS):
            x, y = (i % 2)*627, (i // 2)*627
            tile = atlas.resize((512, 512), Image.Resampling.LANCZOS, box=(x+1, y+1, x+626, y+626))
            tiles[name] = tile.convert("RGB")
        return tiles


def canal_materials():
    return b"".join(tile.convert("RGBA").tobytes() for tile in canal_tiles().values())


def city_materials():
    """Resolve the fixed City palette using the same installed library as stock scenes."""
    data = bytearray()
    try:
        for name, image in native_images(CITY_MATERIALS):
            w, h, pixels = rgba(image)
            data.extend(struct.pack("<III", CITY_MATERIALS.index(name), w, h))
            data.extend(pixels)
    except (RuntimeError, OSError, subprocess.SubprocessError):
        return b""
    return data


def rgba(data):
    check(len(data)>=160 and data[:4]==b"MISC","Unknown CSI format")
    width,height,stride=struct.unpack_from("<3I",data,16)
    fmt=bytes(data[36:44]).rstrip(b"\0")
    check(fmt in (b"RGB",b"ARGB",b"AI") and stride in (2,3,4))
    count=width*height
    check(0<width<=4096 and 0<height<=4096 and len(data)>=160+count*stride)
    pix=np.frombuffer(data,"u1",count*stride,160).reshape(count,stride)
    out=np.full((count,4),255,dtype="u1")
    if stride>=3:
        out[:,:3]=pix[:,2::-1]
        if stride==4:
            out[:,3]=pix[:,3]
    elif fmt==b"AI":
        out[:,:3]=pix[:,:1]
        out[:,3]=pix[:,1]
    else:
        words=np.frombuffer(data,"<u2",count,160)
        for i,label in enumerate(fmt):
            low,high=data[44+i*2:46+i*2]
            check(0<=low<=high<16 and high-low<8)
            maximum=(1<<(high-low+1))-1
            out[:,b"RGBA".index(label)]=(((words>>low)&maximum)*255+maximum//2)//maximum
    return width,height,out.tobytes()


def native_images(names):
    launcher=shutil.which("py.exe")
    if not launcher:
        raise RuntimeError("Windows Python launcher missing.")
    run=subprocess.run([launcher,"-3.10-32","-I",str(Path(__file__).with_name("texture_native.py"))],
                       cwd=GAME,input="\n".join(names).encode("ascii")+b"\n",
                       capture_output=True,timeout=35,creationflags=subprocess.CREATE_NO_WINDOW)
    if run.returncode:
        reason=run.stderr.decode("utf-8","replace").strip().splitlines()
        raise RuntimeError(reason[-1] if reason else "The 32-bit texture reader stopped.")
    start=0
    for name in names:
        length,=struct.unpack_from("<I",run.stdout,start)
        start+=4
        if length:
            yield name,memoryview(run.stdout)[start:start+length]
        start+=length
    check(start==len(run.stdout))


def layers(data,fields):
    # Each face owns its UV references. Shared 3D points can have distinct UVs.
    count=struct.unpack_from("<I",data,fields[0x0617][0])[0]
    ids=np.full((count,4),-1,dtype="<i2")
    coords=np.zeros((count,4,3,2),dtype="<f4")
    if 0x7413 not in fields:
        return ids,coords
    uv=array(data,fields,0x7413,skip=4).reshape(-1,2)
    channels={b"1SAB":0,b"1_ML":1,b"1PLA":2,b"2SAB":3}
    for i,(_,a,b) in enumerate(faces(data,fields)):
        for tag,u,v in chunks(data,a+4,b):
            if tag!=0x063a:
                continue
            for entry,p,q in chunks(data,u+4,v):
                if entry!=0x023b or q-p!=52:
                    continue
                slot=channels.get(data[p+16:p+20])
                if slot is None:
                    continue
                mat=struct.unpack_from("<I",data,p+6)[0]
                a1,b1,c1=struct.unpack_from("<3I",data,p+40)
                check(max(a1,b1,c1)<len(uv) and mat<32768)
                ids[i,slot]=mat
                coords[i,slot,0]=uv[a1]
                coords[i,slot,1]=uv[b1]
                coords[i,slot,2]=uv[c1]
    return ids,coords


def surface_buffer(data):
    embedded,external={},{}
    material,chans=[],[]
    for _,kind,name,f in scene(data):
        if kind=="GLTX":
            idx=int(array(data,f,0x3408,"<u4")[1])
            if 0x8232 in f:
                a,b=f[0x8232]
                embedded[idx]=memoryview(data)[a:b]
            else:
                external[name]=idx
        if kind=="MESH" and 0x7411 in f and 0x0617 in f:
            ids,uv=layers(data,f)
            material.append(ids)
            chans.append(uv)
    ids=np.concatenate(material)
    coords=np.concatenate(chans)
    check(np.isfinite(coords).all())
    used=set(np.unique(ids).tolist())-{-1}
    imgs={idx:buf for idx,buf in embedded.items() if idx in used}
    for name,buf in native_images([n for n,i in external.items() if i in used]):
        imgs[external[name]]=buf
    output=bytearray(struct.pack("<III",len(ids),len(imgs),len(used)))
    output.extend(ids.tobytes())
    output.extend(coords.tobytes())
    for idx,buf in imgs.items():
        w,h,pixels=rgba(buf)
        output.extend(struct.pack("<III",idx,w,h))
        output.extend(pixels)
    return output


PEDESTRIANS = ("Man", "Woman")


def people_buffer():
    """Read the two civilian previews on demand. No model data goes into City files."""
    data = (DB / "people.sb").read_bytes()
    model = None
    textures, meshes = {}, {}
    for _, kind, name, fields in scene(data):
        if kind == "MODL":
            model = name
        if model not in PEDESTRIANS:
            continue
        if kind == "GLTX":
            slot = int(array(data, fields, 0x3408, "<u4")[1])
            textures[model, slot] = name
        if kind == "MESH" and 0x7411 in fields and 0x0617 in fields:
            vertices = array(data, fields, 0x7411, skip=4).reshape(-1, 3)
            transform = array(data, fields, 0x540b)
            check(np.allclose(transform[4:], [1, 1, 1, 0, 0, 0]))
            tri = np.array([face for face, _, _ in faces(data, fields)])
            ids, uv = layers(data, fields)
            slot = int(ids[0, 0])
            check(np.all(ids[:, 0] == slot) and slot in (0, 1))
            meshes[model, slot] = vertices[tri] + transform[1:4], uv[:, 0]
    images = dict(native_images(list(textures.values())))
    output = bytearray()
    for model in PEDESTRIANS:
        for slot in (0, 1):
            xyz, uv = meshes[model, slot]
            w, h, pixels = rgba(images[textures[model, slot]])
            output.extend(struct.pack("<III", xyz.size // 3, w, h))
            output.extend(xyz.tobytes())
            output.extend(uv.tobytes())
            output.extend(pixels)
    return output
