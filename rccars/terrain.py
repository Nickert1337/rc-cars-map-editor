"""3D editor data, conservative broad-phase updates and reversible scene patches."""
from collections import defaultdict
from pathlib import Path
import hashlib
import json
import os
import struct
import tempfile
import numpy as np
from .circuits import chunks, scene, check

# Observed MESH descriptor bits in the Steam scenes. The spatial grid also
# indexes visual meshes, including NC_ siblings of separate CONSTR_ shapes.
COLLISION_SHAPE = 0x0800
NO_COLLISION = 0x20000


def digest(data):
    return hashlib.sha256(data).hexdigest()


def array(data, fields, tag, dtype="<f4", skip=0):
    a,b = fields[tag]
    return np.frombuffer(memoryview(data)[a+skip:b], dtype)


def faces(data, fields):
    a,b = fields[0x0617]
    for kind,u,v in chunks(data,a+4,b):
        check(kind == 0x8218 and data[u+4:u+6] == b"\x19\x34" and
              struct.unpack_from("<I",data,u+10)[0] == 3, "Unknown face type")
        yield struct.unpack_from("<3I",data,u+14), u, v


class World:
    def __init__(self, data):
        self.data = data
        self.parts = []
        self.tree = []
        ancestors = []
        self.materials = {}
        self.count = 0
        for path,kind,name,fields in scene(data):
            if kind=="COLL":
                self.grid = fields
            if kind=="GLTX":
                self.materials[int(array(data,fields,0x3408,"<u4")[1])] = name
            if kind!="MESH":
                continue
            mid = int(array(data,fields,0x3408,"<u4")[1])
            check(mid == len(self.parts))
            # MESH nodes arrive in preorder. Names may repeat even within a
            # group, so keep the ID of the actual enclosing node.
            while ancestors and ancestors[-1][0] >= len(path):
                ancestors.pop()
            parent = ancestors[-1][1] if ancestors else -1
            self.tree.append((name, parent))
            ancestors.append((len(path), mid))
            xyz = array(data,fields,0x7411,skip=4).reshape(-1,3) if 0x7411 in fields else np.empty((0,3))
            self.parts.append((name,fields,self.count,xyz))
            self.count += len(xyz)
        self.ids = array(data,self.grid,0x809c,"<u2")
        self.solid = set(np.unique(self.ids).tolist())

    def export(self, track):
        positions, indices, parts, materials = [], [], [], []
        for mid,(name,fields,start,pts) in enumerate(self.parts):
            if not len(pts):
                continue
            triangles = []
            for idx,u,v in faces(self.data,fields):
                triangles.append(idx)
                mat = -1
                for tag,a,b in chunks(self.data,u+4,v):
                    if tag==0x63a and b-a>=20 and self.data[a+10:a+12]==b'\x3c\x30':
                        mat = struct.unpack_from("<I",self.data,a+16)[0]
                        break
                materials.append(mat)
            tri = np.asarray(triangles,dtype=np.int32)
            check(tri.size and tri.max()<len(pts))
            flags = int(array(self.data,fields,0x3408,"<u4")[4])
            collidable = mid in self.solid and not (flags & NO_COLLISION)
            shape = bool(flags & COLLISION_SHAPE) and mid in self.solid
            parent = self.tree[mid][1]
            parts.append([name,start,len(pts),collidable,len(indices)//3,len(tri),
                          shape,self.tree[parent][0] if parent >= 0 else "",mid])
            positions.extend(pts.ravel().tolist())
            indices.extend((tri+start).ravel().tolist())
        return dict(track=track.path.name, source=track.digest, parts=parts, tree=self.tree, xyz=positions,
                    triangles=indices, route=track.route, markers=track.original, types=track.types, bounds=track.bounds,
                    materials=materials, palette=self.materials)

    def edits(self, terrain):
        check(isinstance(terrain,dict) and len(terrain)<=self.count)
        result = {}
        for key,pos in terrain.items():
            idx = int(key)
            check(str(idx)==key and 0<=idx<self.count and isinstance(pos,(list,tuple)) and len(pos)==3)
            check(all(type(n) in (float,int) and abs(n)<10000 for n in pos))
            result[idx] = pos
        for _,fields,start,pts in self.parts:
            for i in range(len(pts)):
                if start+i in result:
                    check(np.linalg.norm(pts[i]-result[start+i])<12.001, "Displacement exceeds 12 units")
        return result

    def patch(self, track):
        data = self.data
        patch = Patch(data)
        for offset,raw in track.offsets():
            patch.set(offset,raw)
        edits = self.edits(track.terrain)
        grid = Grid(self)
        # Parents precede all descendants. Accumulate additional bounds bottom-up.
        expanded = {}
        for mid in range(len(self.parts)-1,-1,-1):
            _,fields,start,pts = self.parts[mid]
            where = [i for i in range(len(pts)) if start+i in edits]
            if not where:
                continue
            updated = pts.copy()
            updated[where] = [edits[start+i] for i in where]
            changed = np.any(pts != updated,axis=1)
            for i in np.flatnonzero(changed):
                patch.set(fields[0x7411][0]+4+12*int(i),updated[i].tobytes())
            affected = [(j,idx,u,v) for j,(idx,u,v) in enumerate(faces(data,fields))
                        if any(changed[k] for k in idx)]
            for j,idx,u,v in affected:
                tri = updated[list(idx)].astype(float)
                normal = np.cross(tri[1]-tri[0],tri[2]-tri[0])
                length = np.linalg.norm(normal)
                if length<1e-10:
                    continue
                normal /= length
                off = next(a for t,a,b in chunks(data,u+4,v) if t==0x7027)
                patch.set(off,normal.astype("<f4").tobytes())
                if mid in self.solid:
                    grid.include(mid,j,tri)
            if changed.any():
                expanded[mid] = (updated[changed].min(0),updated[changed].max(0))
        # Include edits in the parent mesh bounds and enclosing spheres.
        stack = []
        for mid,(_,fields,_,_) in enumerate(self.parts):
            if 0x7414 not in fields:
                continue
            pos = fields[0x7414][0]
            while stack and stack[-1][1] <= pos:
                stack.pop()
            # Node header immediately precedes the name or descriptor field.
            head = min(a for a,b in fields.values())-16
            check(data[head:head+2] == b"\x00\x92")
            stack.append((mid,struct.unpack_from("<I",data,head+2)[0]))
            if mid in expanded:
                low,high=expanded[mid]
                for parent,_ in stack[:-1]:
                    lo,hi=expanded.get(parent,(low,high))
                    expanded[parent]=(np.minimum(lo,low),np.maximum(hi,high))
        for mid,(low,high) in expanded.items():
            fields = self.parts[mid][1]
            a,_ = fields[0x7414]
            bounds = array(data,fields,0x7414,skip=4).reshape(2,3)
            low,high = np.minimum(low,bounds[0]),np.maximum(high,bounds[1])
            patch.set(a+4,np.array([low,high],dtype="<f4").tobytes())
            if 0x8216 in fields:
                sphere = array(data,fields,0x8216)
                radius = np.linalg.norm(np.maximum(abs(high-sphere[1:]),abs(low-sphere[1:])))
                patch.set(fields[0x8216][0],struct.pack("<f",max(radius,sphere[0])))
            if 0x8215 in fields:
                # Vertical limits and four corners in the XZ plane.
                a = fields[0x8215][0]
                patch.set(a,struct.pack("<ff",low[1],high[1]))
                if np.any(low[[0,2]]<bounds[0,[0,2]]) or np.any(high[[0,2]]>bounds[1,[0,2]]):
                    patch.set(a+8,struct.pack("<8f",low[0],low[2],high[0],low[2],high[0],high[2],low[0],high[2]))
        grid.apply(patch)
        return patch


class Grid:
    """Keep original candidates and include every new triangle bounding box."""
    def __init__(self,world):
        self.world=world
        d,f=world.data,world.grid
        self.dims=array(d,f,0x3498,"<u4",4).astype(int)
        self.lo=array(d,f,0x7099)
        self.hi=array(d,f,0x709a)
        self.scale=self.dims/(self.hi-self.lo)
        self.counts=array(d,f,0x809d,"<u2")
        self.sizes=array(d,f,0x349f,"<u4",4).astype(np.int64)
        self.mask=array(d,f,0x1500,"u1",4)
        self.cells=np.repeat(np.arange(len(self.counts)),self.counts)
        self.keys=self.cells*len(world.parts)+world.ids
        self.starts=np.r_[0,np.cumsum((self.sizes+7)//8)]
        check(self.starts[-1]==len(self.mask) and len(self.keys)==len(self.sizes)
              and np.prod(self.dims)==len(self.counts) and np.all(np.diff(self.keys)>0))
        self.pending=defaultdict(dict)
        self.visits=0

    def include(self,mid,face,tri):
        low=np.maximum(0,np.floor((tri.min(0)-self.lo)*self.scale-0.002).astype(int))
        high=np.minimum(self.dims-1,np.floor((tri.max(0)-self.lo)*self.scale+0.002).astype(int))
        if np.any(low>high):
            return
        self.visits+=int(np.prod(high-low+1))
        check(self.visits<3000000,"Edit too large. Try a smaller area.")
        byte,bit=divmod(face,8)
        ny,nz=map(int,self.dims[1:])
        for x in range(low[0],high[0]+1):
            for y in range(low[1],high[1]+1):
                base=(x*ny+y)*nz
                for z in range(low[2],high[2]+1):
                    entry=self.pending[(base+z)*len(self.world.parts)+mid]
                    entry[byte]=entry.get(byte,0)|(1<<bit)

    def apply(self,patch):
        w=self.world
        d,f=w.data,w.grid
        extra=defaultdict(int)
        extra_masks=0
        inserts=defaultdict(lambda:[bytearray(),bytearray(),bytearray()])
        for key in sorted(self.pending):
            row=int(np.searchsorted(self.keys,key))
            start=int(self.starts[row])
            if row<len(self.keys) and self.keys[row]==key:
                for byte,bits in self.pending[key].items():
                    check(byte<int(self.starts[row+1])-start)
                    orig=int(self.mask[start+byte])
                    if orig|bits != orig:
                        patch.set(f[0x1500][0]+4+start+byte,bytes([orig|bits]))
            else:
                cell,mid=divmod(key,len(w.parts))
                total=struct.unpack_from("<I",d,w.parts[mid][1][0x617][0])[0]
                mask=bytearray((total+7)//8)
                for byte,bits in self.pending[key].items():
                    mask[byte]=bits
                ids,lens,masks=inserts[row]
                ids.extend(struct.pack("<H",mid))
                lens.extend(struct.pack("<I",total))
                masks.extend(mask)
                extra[cell]+=1
                extra_masks+=len(mask)
        if not extra:
            return
        for cell,number in extra.items():
            patch.set(f[0x809d][0]+cell*2,struct.pack("<H",int(self.counts[cell])+number))
        count=sum(extra.values())
        for row,(ids,lens,masks) in inserts.items():
            patch.add(f[0x809c][0]+2*row,ids)
            patch.add(f[0x349f][0]+4+4*row,lens)
            patch.add(f[0x1500][0]+4+int(self.starts[row]),masks)
        for tag in (0x309e,0x349f):
            patch.set(f[tag][0],struct.pack("<I",len(self.keys)+count))
        patch.set(f[0x1500][0],struct.pack("<I",len(self.mask)+extra_masks))
        # Rebase absolute end pointers, including records following COLL.
        shifts=[(f[0x809c][1],2*count),(f[0x349f][1],4*count),(f[0x1500][1],extra_masks)]
        def rebase(a,b):
            for tag,u,v in chunks(d,a,b):
                if v<shifts[0][0]:
                    continue
                change=sum(size for end,size in shifts if end<=v)
                patch.set(u-4,struct.pack("<I",v+change))
                if tag in (0x9200,0x604,0xa05):
                    rebase(u+(0 if tag==0xa05 else 4),v)
        rebase(0,len(d))


class Patch:
    def __init__(self,data):
        self.data=data
        self.ops=[]

    def set(self,offset,raw):
        if self.data[offset:offset+len(raw)]!=raw:
            self.ops.append((offset,len(raw),raw))

    def add(self,offset,raw):
        self.ops.append((offset,0,bytes(raw)))

    def build(self):
        out=bytearray()
        undo=[]
        cursor=0
        for offset,size,new in sorted(self.ops):
            check(cursor<=offset<=len(self.data)-size)
            out.extend(self.data[cursor:offset])
            undo.append((len(out),len(new),self.data[offset:offset+size].hex()))
            out.extend(new)
            cursor=offset+size
        out.extend(self.data[cursor:])
        return out,undo


def reverse(data,undo):
    out=bytearray()
    cursor=0
    for offset,size,old in undo:
        check(cursor<=offset<=len(data)-size and size>=0)
        out.extend(data[cursor:offset])
        out.extend(bytes.fromhex(old))
        cursor=offset+size
    out.extend(data[cursor:])
    return out


def commit(path,data,expected):
    with tempfile.NamedTemporaryFile(dir=path.parent,delete=False) as file:
        temp=Path(file.name)
        try:
            file.write(data)
            file.flush()
            os.fsync(file.fileno())
        finally:
            file.close()
    try:
        check(digest(path.read_bytes())==expected,"The scene was changed externally")
        os.replace(temp,path)
    finally:
        temp.unlink(missing_ok=True)


def install(track,journal):
    data=track.path.read_bytes()
    check(digest(data)==track.digest,"The scene has changed")
    world=World(data)
    result,undo=world.patch(track).build()
    check(undo and reverse(result,undo)==data,"No changes or verification failed")
    test=World(result)
    Grid(test)
    check(test.count==world.count and len(test.parts)==len(world.parts))
    with journal.open("x", encoding="utf-8") as file:
        json.dump(dict(version=2,track=track.path.name,before=track.digest,after=digest(result),undo=undo),file)
        file.flush()
        os.fsync(file.fileno())
    commit(track.path,result,track.digest)


def uninstall(path,obj,journal):
    data=path.read_bytes()
    if digest(data)!=obj["before"]:
        check(digest(data)==obj["after"],"Scene changed externally. Restore canceled.")
        original=reverse(data,obj["undo"])
        check(digest(original)==obj["before"])
        commit(path,original,obj["after"])
    journal.unlink()
