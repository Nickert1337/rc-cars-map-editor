import {Box3, Ray, Triangle, Vector3} from '../three.module.min.js';

// Coordinates relative to the aim point. The car drives along negative Z.
// Leave space for the chassis and a short run-up, independent of view filters.
const clearance=new Box3(new Vector3(-.55,.16,-2.25),new Vector3(.55,1.05,.8));
const wheels=[[-.32,-.5],[.32,-.5],[-.32,.5],[.32,.5]];
const maxBack=3;

function nearbyFaces(model,xyz,origin,forward){
  const faces=[],tri=new Triangle(),box=new Box3(),area=new Box3();
  area.setFromCenterAndSize(origin,new Vector3(9,6,9));
  const right=new Vector3(-forward.z,0,forward.x);
  for(const [,,,solid,offset,count,shape] of model.parts){
    if(!solid&&!shape)continue;
    for(let i=3*offset;i<3*(offset+count);i+=3){
      tri.a.fromArray(xyz,3*model.triangles[i]);
      tri.b.fromArray(xyz,3*model.triangles[i+1]);
      tri.c.fromArray(xyz,3*model.triangles[i+2]);
      box.makeEmpty().expandByPoint(tri.a).expandByPoint(tri.b).expandByPoint(tri.c);
      if(!area.intersectsBox(box))continue;
      for(const v of [tri.a,tri.b,tri.c]){
        v.sub(origin);
        v.set(v.dot(right),v.y,-v.dot(forward));
      }
      const normal=tri.getNormal(new Vector3());
      faces.push({tri:tri.clone(),normal,ground:solid&&!shape&&normal.y>=.72});
    }
  }
  return faces;
}

function floorAt(faces,x,z,expected,tolerance){
  const ray=new Ray(new Vector3(x,expected+tolerance,z),new Vector3(0,-1,0));
  const point=new Vector3();
  let best=null;
  for(const {tri,normal,ground} of faces){
    if(!ground||!ray.intersectTriangle(tri.a,tri.b,tri.c,true,point))continue;
    if(point.y>=expected-tolerance&&(!best||point.y>best.y))best={y:point.y,normal};
  }
  return best;
}

function fits(faces,back,{y,normal}){
  // Follow the road tangent so a gentle hill does not count as a wall.
  const height=(x,z)=>y-(normal.x*x+normal.z*(z-back))/normal.y;
  for(const [x,z] of wheels){
    if(!floorAt(faces,x,z+back,height(x,z+back),.15))return false;
  }
  const local=new Triangle();
  for(const {tri} of faces){
    local.copy(tri);
    for(const v of [local.a,local.b,local.c]){
      v.y-=height(v.x,v.z);
      v.z-=back;
    }
    if(clearance.intersectsTriangle(local))return false;
  }
  return true;
}

export function clearStart(model,xyz,origin,direction){
  const forward=direction.clone().setY(0).normalize();
  const faces=nearbyFaces(model,xyz,origin,forward);
  let expected=0;
  for(let back=0;back<=maxBack;back+=.5){
    const floor=floorAt(faces,0,back,expected,back ? .4 : .02);
    if(!floor)break;
    expected=floor.y;
    if(!fits(faces,back,floor))continue;
    const point=origin.clone().addScaledVector(forward,-back);
    point.y+=floor.y;
    return {point,back};
  }
  return null;
}
