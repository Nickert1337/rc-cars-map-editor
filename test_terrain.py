import unittest
import numpy as np
from circuits import Track, catalog, scene, TRS
from terrain import Grid, World, reverse


class TerrainTests(unittest.TestCase):
    def test_roundtrip(self):
        for name,path in catalog().items():
            with self.subTest(track=name):
                t=Track(path,False)
                world=World(path.read_bytes())
                before=Grid(world)
                source=world.export(t)
                xyz=np.array(source["xyz"]).reshape(-1,3)
                ids=np.argsort(np.linalg.norm(xyz-t.original["Player"][:3],axis=1))[:16]
                project=t.project()
                for category in ("Start", "Gate", "Waypoint", "Object"):
                    key=next(key for key,kind in t.types.items() if kind==category)
                    x,y,z,yaw=t.original[key]
                    project["changes"][key]=(x,y,z,yaw+5)
                project.update(version=2,terrain={str(i):(xyz[i]+[.05,.8,0]).tolist() for i in ids})
                t.load(project)
                self.assertEqual(project,t.project())
                raw,undo=world.patch(t).build()
                result=World(raw)
                for key,values in project["changes"].items():
                    fields=next(f for _,kind,n,f in scene(raw)
                                if kind in ("MARK","INST") and n==key and 0x540B in f)
                    transform=TRS.unpack_from(raw, fields[0x540B][0]+4)
                    np.testing.assert_allclose([*transform[:3],transform[7]],values,rtol=1e-6)
                after=Grid(result)
                self.assertEqual(reverse(raw,undo),world.data)
                self.assertEqual(world.count,result.count)
                pts=np.vstack([part[-1] for part in result.parts])
                np.testing.assert_allclose(pts[ids],xyz[ids]+[.05,.8,0],atol=1e-5)
                # All old collision candidates must still occur in the same grid cells.
                new_rows=np.searchsorted(after.keys,before.keys)
                np.testing.assert_array_equal(after.keys[new_rows],before.keys)
                np.testing.assert_array_equal(after.sizes[new_rows],before.sizes)
                shifts=after.starts[new_rows]-before.starts[:-1]
                new_pos=np.arange(len(before.mask))+np.repeat(shifts,np.diff(before.starts))
                np.testing.assert_array_equal(before.mask & after.mask[new_pos],before.mask)
                project["terrain"]={"9999999":[1,2,3]}
                with self.assertRaises(ValueError):
                    t.load(project)
