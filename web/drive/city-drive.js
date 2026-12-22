import * as T from '../three.module.min.js';
import {vehicle} from './vehicle.js';
import {drivingParts} from '../city/city.js';
import {streetMotion} from './street-props.js';

const vec=(...a)=>new T.Vector3(...a);
const cell=x=>Math.floor(x/2);
const index=(x,z)=>x+z*65536;
const radius=.34;

// Rebuild from the edited vertices on each drive. Multiple heights in a cell
// keep the track under the viaduct separate from the track on top.
export function cityCollision(model,xyz,crowd=null){
  const grid=new Map(),tri=new T.Triangle(),bounds=new T.Box3(),normal=vec();
  const ray=new T.Ray(vec(),vec(0,-1,0)),contact=vec(),indices=model.triangles;
  function read(i){
    tri.a.fromArray(xyz,3*indices[i]);
    tri.b.fromArray(xyz,3*indices[i+1]);
    tri.c.fromArray(xyz,3*indices[i+2]);
  }
  for(const [name,,,solid,offset,count,shape] of drivingParts(model)){
    if((!solid&&!shape)||(crowd&&crowd.names.has(name)))continue;
    const roadEnd=model.roadOffsets?.has(offset)?3*(offset+model.roadSteps*24):0;
    for(let i=3*offset;i<3*(offset+count);i+=3){
      read(i);
      bounds.makeEmpty().expandByPoint(tri.a).expandByPoint(tri.b).expandByPoint(tri.c);
      const entry={i,name,road:i<roadEnd,min:bounds.min.y,max:bounds.max.y,up:tri.getNormal(normal).y};
      bounds.expandByScalar(radius);
      for(let x=cell(bounds.min.x);x<=cell(bounds.max.x);x++)
        for(let z=cell(bounds.min.z);z<=cell(bounds.max.z);z++){
          const key=index(x,z);
          if(!grid.has(key))grid.set(key,[]);
          grid.get(key).push(entry);
        }
    }
  }
  function ground(x,y,z,contactInfo){
    const faces=grid.get(index(cell(x),cell(z)))||[];
    ray.origin.set(x,y+.13,z);
    let floor=-Infinity;
    for(const face of faces){
      if(face.up<.76||face.min>ray.origin.y||face.max<y-.34||face.max<=floor)continue;
      read(face.i);
      if(ray.intersectTriangle(tri.a,tri.b,tri.c,true,contact)&&contact.y>floor){
        floor=contact.y;
        if(contactInfo&&model.iceFaces)contactInfo.icy=model.iceFaces.has(face.i/3);
      }
    }
    return floor;
  }
  function probe(x,y,z,air=false){
    const faces=grid.get(index(cell(x),cell(z)))||[];
    const result={};
    const floor=result.floor=ground(x,y,z,result);
    if(!Number.isFinite(floor)&&!air)return {hit:'Edge of road'};
    const height=air?y:floor;
    bounds.min.set(x-radius,height+.15,z-radius);
    bounds.max.set(x+radius,height+.59,z+radius);
    if(crowd)for(const actor of crowd.actors){
      if(bounds.intersectsBox(actor.bounds))return {hit:actor.name};
    }
    for(const face of faces){
      if(face.min>bounds.max.y||face.max<bounds.min.y)continue;
      // The chassis tilts with continuous slopes. Keep walls, steep edits,
      // raised decks and separate props in the narrow-phase collision test.
      if(face.road&&face.up>.84&&face.min<height+.23&&!air)continue;
      read(face.i);
      if(bounds.intersectsTriangle(tri)){
        const wall=Math.abs(face.up)<.3?tri.getNormal(vec()).setY(0).normalize():null;
        return {hit:face.name,wall};
      }
    }
    return result;
  }
  probe.ground=ground;
  return probe;
}

// Use a separate pose buffer so animated legs and moving collision boxes
// never change a project or an exported mesh.
export function shoppers(model,xyz){
  if(model.nativePeople){
    const ground=model.roadSampler?.(xyz);
    const actors=model.shoppers.map((a,i)=>{
      const home=new T.Box3(vec(a.x-.22,a.y,a.z-.22),vec(a.x+.22,a.y+1.85,a.z+.22));
      return {...a,name:'Shopper '+(i+1),home,bounds:home.clone()};
    });
    let time=0;
    function walk(dt){
      time+=dt;
      actors.forEach((a,i)=>{
        const start=model.shoppers[i],phase=time*(.94+.08*i),t=.5-.5*Math.cos(phase);
        a.x=start.x+a.dx*t;a.z=start.z+a.dz*t;
        a.y=ground?.(a.x,a.z,start.y)??start.y;
        a.back=Math.sin(phase)<0;
        a.stride=Math.sin(time*10)*Math.sin(phase);
        a.bounds.copy(a.home).translate(vec(a.dx*t,a.y-start.y,a.dz*t));
      });
    }
    return {actors,names:new Set(),walk};
  }
  const pose=new Float32Array(xyz);
  const actors=model.shoppers.map(actor=>{
    const [name,start,count]=model.parts[actor.part];
    const home=new T.Box3().setFromArray(pose.subarray(start*3,(start+count)*3));
    return {...actor,name,start,count,home,bounds:home.clone()};
  });
  const offset=vec(),names=new Set(actors.map(a=>a.name));
  let time=0;
  function walk(dt){
    time+=dt;
    for(const a of actors){
      const phase=time*(.92+.06*a.part%0.21),t=.5-.5*Math.cos(phase);
      offset.set(a.dx*t,0,a.dz*t);
      a.bounds.copy(a.home).translate(offset);
      const center=(a.home.min.x+a.home.max.x)/2;
      const back=Math.sin(phase)<0;
      const stride=.23*Math.sin(time*10)*Math.sin(phase);
      for(let i=a.start;i<a.start+a.count;i++){
        const j=3*i;
        pose[j]=(back?2*center-xyz[j]:xyz[j])+offset.x;
        pose[j+1]=xyz[j]+.044*Math.abs(stride/.23);
        pose[j+2]=xyz[j+2]+offset.z;
      }
      for(const [first,last,side] of a.legs)for(let i=first*3;i<last*3;i+=3){
        const scale=Math.max(0,1-(xyz[i+1]-a.home.min.y)/.94);
        pose[i]+=side*stride*scale;
        pose[i+1]+=scale*Math.max(0,side*Math.cos(time*10))*.073;
      }
    }
  }
  return {actors,names,pose,walk};
}

// Follow slopes and carry takeoff velocity across a gap. Substeps are shared
// by the lap camera and manual drive so both use the same landing test.
export function suspension(probe){
  let vy=0,airborne=false,launchHeight=0;
  return function step(x,y,z,dt){
    if(!airborne){
      const next=probe(x,y,z);
      if(!next.hit){
        vy=dt>0?T.MathUtils.clamp((next.floor-y)/dt,-4,4):0;
        return next;
      }
      if(next.hit!=='Edge of road'||vy<.4)return next;
      airborne=true;launchHeight=y;
    }
    const height=y+vy*dt-4.905*dt*dt;
    vy-=9.81*dt;
    const next=probe(x,height,z,true);
    if(next.hit)return next;
    if(vy<=0&&next.floor>=height-.002){
      airborne=false;vy=0;
      return {floor:next.floor};
    }
    return height<launchHeight-5?{hit:'Missed jump. Press R to reset',missed:true}:{floor:height,airborne};
  };
}

export function driver(model,xyz,player,crowd=null,changes={}){
  const probe=cityCollision(model,xyz,crowd),step=suspension(probe);
  const position=vec().fromArray(player);
  const start=probe(position.x,position.y-.4,position.z);
  if(start.hit)throw Error('Start blocked by '+start.hit+'. Move Player onto open ground.');
  position.y=start.floor;
  const motion=streetMotion(model,changes,probe);
  const car=vehicle(position,T.MathUtils.degToRad(player[3]),probe.ground,step,crowd,motion);
  function spawn(){
    if(car.airborne)return null;
    const {x,y,z}=position,contact=probe(x,y,z);
    if(contact.hit||Math.abs(y-contact.floor)>.05)return null;
    const yaw=Math.atan2(Math.sin(car.yaw),Math.cos(car.yaw));
    return [x,contact.floor+.48,z,T.MathUtils.radToDeg(yaw)];
  }
  function view(camera,buggy,hood=false){
    const {yaw:angle,pitch,roll}=car;
    if(!buggy||hood){
      if(buggy)buggy.visible=false;
      camera.position.copy(position);camera.position.y+=.49+car.heave;
      camera.rotation.set(pitch*.72-.073,angle+Math.PI,-roll*.4,'YXZ');
      return;
    }
    const dx=Math.sin(angle),dz=Math.cos(angle);
    buggy.position.copy(position);buggy.position.y+=car.heave;
    buggy.rotation.set(-pitch,angle,roll,'YXZ');
    buggy.userData.pose(car);
    // Bring the camera forward under counters and when backing up against a wall.
    let arm=0;
    for(let i=1;i<=12;i++){
      const d=i*.16,h=.06+d*((model.district?.19:.29)-.6*pitch);
      if(probe(position.x-dx*d,position.y+h,position.z-dz*d,true).hit)break;
      arm=d;
    }
    buggy.visible=arm>.8;
    if(!buggy.visible)return view(camera,null);
    camera.position.copy(position).add(vec(-dx*arm,.46+arm*((model.district?.19:.29)-.6*pitch),-dz*arm));
    camera.rotation.set((model.district?-.091:-.185)+pitch*.6,angle+Math.PI,0,'YXZ');
  }
  return Object.assign(car,{view,spawn,motion});
}

// The chase car is a view aid. It is independent of the scene and export.
export function chaseCar(){
  const car=new T.Group(),red=0xe73c26,black=0x202129,white=0xf5ebd6;
  function add(geo,color,x,y,z){
    const part=new T.Mesh(geo,new T.MeshLambertMaterial({color}));
    part.position.set(x,y,z);car.add(part);return part;
  }
  function block(x,y,z,w,h,d,color){return add(new T.BoxGeometry(w,h,d),color,x,y,z)}
  block(0,.122,0,.32,.087,.58,black);
  block(0,.193,0,.34,.1,.54,red);
  block(0,.212,.04,.055,.069,.48,white);
  block(0,.249,-.023,.232,.102,.229,0x243b4c);
  block(0,.303,-.023,.244,.029,.21,red);
  block(0,.32,-.023,.056,.008,.21,white);
  block(0,.297,-.298,.469,.036,.13,black).rotation.x=.12;
  const wheels=[],lamps=[];
  for(const s of [-1,1]){
    block(s*.14,.249,-.265,.028,.09,.03,black);
    lamps.push(block(s*.12,.174,-.275,.077,.022,.015,0xff9632));
    for(const z of [-.198,.198]){
      const wheel=new T.Group();
      wheel.position.set(s*.231,.116,z);
      car.add(wheel);wheels.push(wheel);
      for(const [r,w,color] of [[.116,.122,black],[.061,.126,0xd6c6ab]]){
        const tyre=add(new T.CylinderGeometry(r,r,w,16),color,0,0,0);
        tyre.rotation.z=Math.PI/2;wheel.add(tyre);
      }
      wheel.add(block(s*.064,0,0,.005,.014,.1,black));
      block(s*.175,.161,z-.07,.023,.132,.026,0xff8a15).rotation.z=s*.37;
    }
  }
  block(-.12,.393,-.16,.009,.4,.009,black);
  add(new T.SphereGeometry(.023,8,6),0xffbd19,-.12,.595,-.16);
  const shadow=add(new T.CircleGeometry(.33,18),black,0,.019,0);
  shadow.rotation.x=-Math.PI/2;
  shadow.material.transparent=true;shadow.material.opacity=.45;
  car.userData.pose=state=>{
    wheels.forEach((wheel,i)=>{
      wheel.rotation.set(state.spin,wheel.position.z>0?-state.steering*.39:0,0,'YXZ');
      wheel.position.y=.116+state.wheels[i]-state.heave;
    });
    for(const light of lamps)light.material.emissive.setHex(state.braking?0xff2914:0x540900);
    shadow.visible=!state.airborne;
  };
  return car;
}

export function lapClock(gates){
  let index=0,elapsed=0,previous=null;
  return function tick(position,dt){
    if(index)elapsed+=dt;
    const [x,y,z]=gates[index%gates.length];
    if(Math.hypot(position.x-x,position.z-z)<1.9&&Math.abs(position.y-y)<1.3){
      if(index===gates.length){previous=elapsed;elapsed=0;index=1}
      else index++;
    }
    return {index,elapsed,previous};
  };
}
