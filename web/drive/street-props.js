import * as T from '../three.module.min.js';

// Model pivots and extents in game units. These do not scale with the street.
export function objectHeight(kind){
  return kind==='Ball_CB'?.225:kind==='Conus'?.095:.1;
}

const up=new T.Vector3(0,1,0);

// The race owns the moving poses. Editing, saving and exporting always use
// the original markers plus the user's explicit position and heading edits.
export function streetMotion(model,changes,probe){
  if(!model.objects)return null;
  const bodies=Object.entries(model.objects).map(([name,kind])=>{
    const pose=changes[name]||model.markers[name];
    const radius=kind==='Ball_CB'?.225:kind==='Conus'?.165:.05;
    return {name,kind,radius,position:new T.Vector3().fromArray(pose),
      rotation:new T.Quaternion().setFromAxisAngle(up,T.MathUtils.degToRad(pose[3])),
      velocity:new T.Vector3(),active:false};
  });
  const axis=new T.Vector3(),turn=new T.Quaternion();
  function clearance(body){
    if(body.kind==='Ball_CB')return body.radius;
    const y=axis.copy(up).applyQuaternion(body.rotation).y;
    const side=Math.sqrt(Math.max(0,1-y*y));
    if(body.kind==='Conus')return Math.max(.095*y+.165*side,-.329*y+.04*side);
    return Math.abs(y)*.1+.05*side;
  }
  function step(dt,car,dx,dz,vx,vz){
    for(const body of bodies){
      const {position:p,velocity:v,radius:r}=body;
      const x=p.x-car.x,z=p.z-car.z;
      const lateral=x*dz-z*dx,along=x*dx+z*dz;
      // Closest point on the oriented chassis, including reverse and side hits.
      const a=lateral-T.MathUtils.clamp(lateral,-.29,.29);
      const b=along-T.MathUtils.clamp(along,-.36,.36);
      const dist=Math.hypot(a,b);
      if(dist<r&&p.y+r>car.y+.02&&p.y-r<car.y+.39){
        const nx=dist?(a*dz+b*dx)/dist:dx,nz=dist?(b*dz-a*dx)/dist:dz;
        const approach=(vx-v.x)*nx+(vz-v.z)*nz;
        if(approach>0){
          const impulse=approach*(body.kind==='Conus'?1.06:1.32);
          v.x+=nx*impulse;v.z+=nz*impulse;
          v.y=Math.min(2.6,.24*impulse);
          body.active=true;
        }
      }
      if(!body.active)continue;
      const nextX=p.x+v.x*dt,nextZ=p.z+v.z*dt;
      const floor=probe.ground(nextX,p.y,nextZ);
      const speed=Math.hypot(v.x,v.z);
      if(speed>.001){
        axis.set(v.z/speed,0,-v.x/speed);
        turn.setFromAxisAngle(axis,Math.min(28,speed/r)*dt);
        body.rotation.premultiply(turn).normalize();
      }
      const bottom=clearance(body);
      const wall=probe(nextX,p.y-bottom,nextZ,true).wall;
      if(wall&&v.dot(wall)<0)v.addScaledVector(wall,-1.35*v.dot(wall));
      else {p.x=nextX;p.z=nextZ}
      v.y-=9.81*dt;
      p.y+=v.y*dt;
      if(Number.isFinite(floor)&&p.y-bottom<=floor){
        p.y=floor+bottom;
        v.y=v.y<-.55?-v.y*(body.kind==='Ball_CB'?.55:.24):0;
        const drag=Math.exp(-(body.kind==='Ball_CB'?1.8:3.3)*dt);
        v.x*=drag;v.z*=drag;
        if(v.lengthSq()<.0025){v.set(0,0,0);body.active=false}
      }else if(p.y<model.bounds[0][1]-1)body.active=false;
    }
  }
  return {bodies,step};
}

// Lightweight browser stand-ins. Native races resolve the original models by name.
export function streetMeshes(scene,model,marker){
  if(!model.objects)return null;
  const root=new T.Group(),items=new Map();
  scene.add(root);
  for(const [name,kind] of Object.entries(model.objects)){
    const group=new T.Group();
    items.set(name,group);root.add(group);
    function add(geometry,color,y=0){
      const mesh=new T.Mesh(geometry,new T.MeshLambertMaterial({color}));
      mesh.position.y=y;mesh.receiveShadow=true;group.add(mesh);
      return mesh;
    }
    const band=(top,base,h,y,color)=>add(new T.CylinderGeometry(top,base,h,12),color,y);
    if(kind==='Conus'){
      add(new T.BoxGeometry(.32,.048,.32),0x2d3034,-.071);
      band(.029,.143,.376,.141,0xff5308);
      band(.069,.092,.074,.17,0xfff9ea);
    }else if(kind==='Ball_CB'){
      const ball=add(new T.SphereGeometry(.225,16,12),0xffcf3a);
      const colors=[];
      for(let i=0;i<ball.geometry.attributes.position.count;i++){
        const stripe=Math.floor(ball.geometry.attributes.uv.getX(i)*8);
        colors.push(...new T.Color(stripe%2?0x208abb:0xfff1cc).toArray());
      }
      ball.geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
      ball.material.color.set(0xffffff);ball.material.vertexColors=true;
    }else{
      band(.05,.05,.19,0,kind==='Cola'?0xe3281d:0x128cc6);
      for(const sign of [-1,1]){
        band(.049,.049,.008,.096*sign,0xb7c1c9);
        band(.0505,.0505,.014,.042*sign,0xfff1da);
      }
      band(.026,.026,.004,.101,0x596068);
      add(new T.BoxGeometry(.012,.006,.031),0xcfd4d8,.104);
    }
  }
  function reset(){
    for(const [name,item] of items){
      const pos=marker(name);
      item.position.fromArray(pos);item.rotation.set(0,T.MathUtils.degToRad(pos[3]),0);
    }
  }
  reset();
  return {reset,update(motion){
    for(const body of motion.bodies){
      const item=items.get(body.name);
      item.position.copy(body.position);item.quaternion.copy(body.rotation);
    }
  },dispose(){
    scene.remove(root);
    root.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.dispose()}});
  }};
}
