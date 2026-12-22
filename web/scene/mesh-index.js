import * as T from '../three.module.min.js';

// The scene format assigns a contiguous vertex and face range to each part.
// Keep the original indices, including when a brush changes the part's bounds.
export function meshIndex(model,xyz){
  const {parts,triangles,materials,palette}=model;
  const boxes=parts.map(()=>new T.Box3());
  const hidden={};
  for(const [id,label] of Object.entries(palette))hidden[id]=/^(sky_up|icon_)/i.test(label);
  const a=new T.Vector3(),b=a.clone(),c=a.clone(),point=a.clone();
  function refit(id){
    const [,first,count]=parts[id],box=boxes[id].makeEmpty();
    for(let i=first*3;i<(first+count)*3;i+=3)box.expandByPoint(point.fromArray(xyz,i));
  }
  boxes.forEach((_,i)=>refit(i));
  function nearest(ray,solidOnly=false,shell=false){
    let best=null,limit=Infinity;
    for(let id=0;id<parts.length;id++){
      const part=parts[id],box=boxes[id];
      if(Boolean(part[6])!==shell||(solidOnly&&!part[3])||box.isEmpty())continue;
      if(!box.containsPoint(ray.origin)&&
        (!ray.intersectBox(box,point)||point.distanceToSquared(ray.origin)>limit))continue;
      const end=part[4]+part[5];
      for(let f=part[4];f<end;f++){
        if(!shell&&hidden[materials[f]])continue;
        const i=triangles[3*f],j=triangles[3*f+1],k=triangles[3*f+2];
        a.fromArray(xyz,3*i);b.fromArray(xyz,3*j);c.fromArray(xyz,3*k);
        if(!ray.intersectTriangle(a,b,c,false,point))continue;
        const d=point.distanceToSquared(ray.origin);
        if(d>=limit)continue;
        limit=d;
        best={distance:Math.sqrt(d),point:point.clone(),
          face:{a:i,b:j,c:k,normal:T.Triangle.getNormal(a,b,c,new T.Vector3())}};
      }
    }
    return best;
  }
  return {boxes,refit,nearest};
}

// City parts never share vertices. Rebuild smooth normals only within the
// changed ranges, using the same area weighting as BufferGeometry.
export function refreshParts(geometry,model,changed){
  const {position,normal}=geometry.attributes;
  const a=new T.Vector3(),b=a.clone(),c=a.clone(),n=a.clone();
  const tri=model.triangles;
  for(const id of changed){
    const [,first,count,,offset,faces]=model.parts[id];
    position.addUpdateRange(first*3,count*3);
    normal.addUpdateRange(first*3,count*3);
    normal.array.fill(0,first*3,(first+count)*3);
    for(let j=offset*3;j<(offset+faces)*3;j+=3){
      a.fromBufferAttribute(position,tri[j]);
      b.fromBufferAttribute(position,tri[j+1]);
      c.fromBufferAttribute(position,tri[j+2]);
      c.sub(b).cross(a.sub(b));
      for(let k=j;k<j+3;k++)n.fromBufferAttribute(normal,tri[k]).add(c).toArray(normal.array,3*tri[k]);
    }
    for(let i=first;i<first+count;i++)n.fromBufferAttribute(normal,i).normalize().toArray(normal.array,3*i);
  }
  position.needsUpdate=normal.needsUpdate=true;
}
